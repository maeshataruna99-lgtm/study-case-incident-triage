import { AiTriageService } from "../backend/src/services/ai-triage.service";

/**
 * Pengujian parser output AI Triage untuk memastikan respons valid terstruktur
 * serta fallback aman ketika LLM mengembalikan JSON rusak atau enum tidak sah.
 */
describe("AI Triage Output Parsing", () => {
  const service = new AiTriageService({
    provider: "mock",
    apiKey: "",
    model: "mock",
    timeoutMs: 1000,
  });

  it("mem-parsing JSON valid di dalam markdown code fence dan membatasi ringkasan maksimal 2 kalimat", () => {
    const rawLlmOutput = [
      "Berikut hasil analisis:",
      "```json",
      JSON.stringify({
        category: "Billing",
        sentiment: "Negative",
        urgency: "High",
        summary:
          "Saldo pelanggan terpotong ganda saat checkout. Segera lakukan rekonsiliasi transaksi. Kalimat ketiga ini seharusnya dipangkas.",
      }),
      "```",
    ].join("\n");

    const parsed = service.parseAiResponse(
      rawLlmOutput,
      "Saldo saya terpotong dua kali.",
      "Siti Rahmawati",
      "openai",
    );

    expect(parsed.category).toBe("Billing");
    expect(parsed.sentiment).toBe("Negative");
    expect(parsed.urgency).toBe("High");
    expect(parsed.providerUsed).toBe("openai");
    expect(parsed.summary).not.toContain("Kalimat ketiga");
  });

  it("jatuh ke fallback aman ketika LLM mengembalikan teks non-JSON", () => {
    const malformed = "Maaf, saya tidak dapat memproses permintaan ini sebagai JSON.";

    const parsed = service.parseAiResponse(
      malformed,
      "Aplikasi force close saat klik tombol bayar!",
      "Budi Santoso",
      "gemini",
    );

    expect(parsed.category).toBe("Bug/Technical Issue");
    expect(parsed.urgency).toBe("Critical");
    expect(parsed.sentiment).toBe("Negative");
    expect(parsed.providerUsed).toBe("gemini:safe-fallback");
  });

  it("jatuh ke fallback aman ketika enum kategori atau urgensi di luar spesifikasi", () => {
    const invalidEnumJson = JSON.stringify({
      category: "UnknownCategory",
      sentiment: "Angry",
      urgency: "SuperUrgent",
      summary: "Ringkasan tidak valid.",
    });

    const parsed = service.parseAiResponse(
      invalidEnumJson,
      "Saldo saya terpotong dua kali untuk invoice #99.",
      "Siti Rahmawati",
      "openrouter",
    );

    expect(["Bug/Technical Issue", "Billing", "Feature Request", "General Inquiry"]).toContain(
      parsed.category,
    );
    expect(["Low", "Medium", "High", "Critical"]).toContain(parsed.urgency);
    expect(parsed.providerUsed).toBe("openrouter:schema-fallback");
  });

  it("menyusun payload multimodal DeepSeek dengan part image_url ketika lampiran gambar tersedia", () => {
    const deepseekService = new AiTriageService({
      provider: "deepseek",
      apiKey: "test-key",
      model: "deepseek-flash",
      timeoutMs: 5000,
      deepseekBaseUrl: "https://api.deepseek.com",
    });

    const payload = deepseekService.buildDeepSeekPayload(
      "Tombol bayar error seperti di screenshot ini",
      "Budi Santoso",
      "https://example.com/error-checkout.png",
    );

    expect(payload.model).toBe("deepseek-flash");
    expect(payload.response_format).toEqual({ type: "json_object" });
    const userMsg = payload.messages[1];
    expect(Array.isArray(userMsg.content)).toBe(true);
    if (Array.isArray(userMsg.content)) {
      expect(userMsg.content[0].type).toBe("text");
      expect(userMsg.content[1]).toEqual({
        type: "image_url",
        image_url: { url: "https://example.com/error-checkout.png" },
      });
    }
  });
});
