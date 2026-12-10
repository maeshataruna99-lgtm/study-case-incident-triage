import { aiTriageOutputSchema } from "../dtos/incident.dto";
import type {
  AiTriageResult,
  IncidentCategory,
  IncidentSentiment,
  IncidentUrgency,
} from "../entities/incident.entity";

/**
 * Konfigurasi opsi untuk layanan AI Triage.
 */
export interface AiTriageConfig {
  provider: "mock" | "openai" | "gemini" | "openrouter";
  apiKey: string;
  model: string;
  timeoutMs: number;
}

/**
 * Kontrak layanan analisis NLP / AI Triage agar mudah disubstitusi saat pengujian.
 */
export interface IAiTriageService {
  analyze(messageText: string, customerName: string): Promise<AiTriageResult>;
}

/**
 * Memotong ringkasan agar tidak melebihi batas maksimal 2 kalimat sesuai spesifikasi.
 */
function limitToTwoSentences(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const sentences = cleaned.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  if (sentences.length <= 2) {
    return cleaned;
  }
  return sentences.slice(0, 2).join(" ");
}

/**
 * Mengambil blok JSON dari respons teks LLM (termasuk jika dibungkus markdown code fence).
 */
function extractJsonObject(rawText: string): string | null {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  return candidate.slice(firstBrace, lastBrace + 1);
}

/**
 * Layanan AI Triage berbasis OOP yang menggabungkan pemanggilan LLM (OpenAI/Gemini/OpenRouter)
 * dengan parser JSON aman serta structured mock fallback agar pipeline tidak pernah crash.
 */
export class AiTriageService implements IAiTriageService {
  constructor(private readonly config: AiTriageConfig) {}

  /**
   * Menganalisis teks pesan pelanggan dan mengembalikan klasifikasi terstruktur.
   */
  async analyze(messageText: string, customerName: string): Promise<AiTriageResult> {
    if (this.config.provider === "mock" || !this.config.apiKey.trim()) {
      return this.analyzeWithHeuristicMock(messageText, customerName, "mock");
    }

    try {
      const rawResponse = await this.callExternalLlm(messageText, customerName);
      return this.parseAiResponse(rawResponse, messageText, customerName, this.config.provider);
    } catch {
      return this.analyzeWithHeuristicMock(
        messageText,
        customerName,
        `${this.config.provider}:fallback-mock`,
      );
    }
  }

  /**
   * Mem-parsing teks mentah respons LLM secara aman terhadap skema Zod ketat.
   * Jika JSON rusak atau nilai enum tidak valid, otomatis jatuh ke hasil fallback yang aman.
   */
  parseAiResponse(
    rawText: string,
    originalMessage: string,
    customerName: string,
    providerLabel = "llm",
  ): AiTriageResult {
    const jsonChunk = extractJsonObject(rawText);
    if (!jsonChunk) {
      return this.analyzeWithHeuristicMock(
        originalMessage,
        customerName,
        `${providerLabel}:safe-fallback`,
      );
    }

    try {
      const parsedJson: unknown = JSON.parse(jsonChunk);
      const validated = aiTriageOutputSchema.safeParse(parsedJson);

      if (!validated.success) {
        return this.analyzeWithHeuristicMock(
          originalMessage,
          customerName,
          `${providerLabel}:schema-fallback`,
        );
      }

      return {
        category: validated.data.category,
        sentiment: validated.data.sentiment,
        urgency: validated.data.urgency,
        summary: limitToTwoSentences(validated.data.summary),
        providerUsed: providerLabel,
      };
    } catch {
      return this.analyzeWithHeuristicMock(
        originalMessage,
        customerName,
        `${providerLabel}:json-fallback`,
      );
    }
  }

  /**
   * Analyzer deterministik berbasis kata kunci (bahasa Indonesia & Inggris)
   * yang berperan sebagai structured mock dan fallback aman.
   */
  private analyzeWithHeuristicMock(
    messageText: string,
    customerName: string,
    providerUsed: string,
  ): AiTriageResult {
    const text = messageText.toLowerCase();

    const isCriticalBug =
      /(force close|crash|down|tidak bisa bayar|gagal bayar|error 500|data hilang|terkunci|hack|kebocoran)/.test(
        text,
      );
    const isBilling =
      /(bayar|saldo|terpotong|refund|invoice|tagihan|voucher|promo|pembayaran|charge|billing|double|ganda)/.test(
        text,
      );
    const isTechnical =
      /(bug|error|crash|force close|lambat|lemot|loading|timeout|blank|tidak bisa login|gagal memuat|hang)/.test(
        text,
      );
    const isFeature =
      /(fitur|tambah|usulan|saran|export|ekspor|request|dark mode|integrasi|bisa tidak ditambahkan)/.test(
        text,
      );

    let category: IncidentCategory = "General Inquiry";
    if (isCriticalBug && isTechnical) {
      category = "Bug/Technical Issue";
    } else if (isBilling && !isCriticalBug) {
      category = "Billing";
    } else if (isTechnical) {
      category = "Bug/Technical Issue";
    } else if (isFeature) {
      category = "Feature Request";
    }

    const isNegative =
      /(force close|crash|gagal|error|terpotong|lambat|lemot|tidak bisa|kecewa|parah|rusak|buruk|stuck|pending|!)/.test(
        text,
      );
    const isPositive =
      /(bagus|keren|suka|terima kasih|membantu|mantap|apakah bisa ditambahkan|usulan)/.test(text);

    let sentiment: IncidentSentiment = "Neutral";
    if (isNegative) {
      sentiment = "Negative";
    } else if (isPositive) {
      sentiment = "Positive";
    }

    let urgency: IncidentUrgency = "Low";
    if (isCriticalBug || /(darurat|urgent|segera|kritis|semua user)/.test(text)) {
      urgency = "Critical";
    } else if (
      /(terpotong dua kali|double|ganda|tidak bisa login|lambat|timeout|gagal)/.test(text)
    ) {
      urgency = "High";
    } else if (category === "Billing" || category === "Bug/Technical Issue") {
      urgency = "Medium";
    }

    const summaryByCategory: Record<IncidentCategory, string> = {
      "Bug/Technical Issue": `${customerName} melaporkan kendala teknis: "${messageText.slice(0, 90)}". Segera reproduksi bug dan tindak lanjuti ke tim engineering.`,
      Billing: `${customerName} melaporkan isu penagihan atau transaksi. Verifikasi mutasi pembayaran dan konfirmasi status penyelesaian ke pelanggan.`,
      "Feature Request": `${customerName} mengajukan usulan pengembangan fitur baru. Catat kebutuhan ini ke backlog produk untuk evaluasi prioritas.`,
      "General Inquiry": `${customerName} menyampaikan pertanyaan umum terkait layanan. Berikan jawaban informatif sesuai panduan operasional.`,
    };

    return {
      category,
      sentiment,
      urgency,
      summary: limitToTwoSentences(summaryByCategory[category]),
      providerUsed,
    };
  }

  /**
   * Memanggil endpoint LLM eksternal dengan batas timeout ketat menggunakan AbortController.
   */
  private async callExternalLlm(messageText: string, customerName: string): Promise<string> {
    const prompt = [
      "Analisis pesan pelanggan berikut dan kembalikan HANYA objek JSON valid tanpa penjelasan tambahan.",
      'Format wajib: {"category": "Bug/Technical Issue"|"Billing"|"Feature Request"|"General Inquiry", "sentiment": "Positive"|"Neutral"|"Negative", "urgency": "Low"|"Medium"|"High"|"Critical", "summary": "ringkasan actionable maksimal 2 kalimat"}',
      `Pelanggan: ${customerName}`,
      `Pesan: ${messageText}`,
    ].join("\n");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      if (this.config.provider === "gemini") {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.config.model)}:generateContent?key=${encodeURIComponent(this.config.apiKey)}`;
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Gemini HTTP ${response.status}`);
        }
        const data = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      }

      const endpoint =
        this.config.provider === "openrouter"
          ? "https://openrouter.ai/api/v1/chat/completions"
          : "https://api.openai.com/v1/chat/completions";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          temperature: 0,
          messages: [{ role: "user", content: prompt }],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`${this.config.provider} HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content ?? "";
    } finally {
      clearTimeout(timer);
    }
  }
}
