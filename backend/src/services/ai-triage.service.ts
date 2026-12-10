import { aiTriageOutputSchema } from "../dtos/incident.dto";
import type {
  AiTriageResult,
  IncidentCategory,
  IncidentSentiment,
  IncidentUrgency,
} from "../entities/incident.entity";

/**
 * Konfigurasi opsi untuk layanan AI Triage (termasuk DeepSeek multimodal).
 */
export interface AiTriageConfig {
  provider: "mock" | "deepseek" | "openai" | "gemini" | "openrouter";
  apiKey: string;
  model: string;
  timeoutMs: number;
  deepseekBaseUrl?: string;
}

/**
 * Bagian konten multimodal bergaya OpenAI/DeepSeek Chat Completions API.
 */
export type MultimodalContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

/**
 * Struktur payload request ke endpoint DeepSeek Chat Completions (`/chat/completions`).
 */
export interface DeepSeekChatRequest {
  model: string;
  temperature: number;
  stream: boolean;
  response_format: { type: "json_object" };
  messages: Array<{
    role: "system" | "user";
    content: string | MultimodalContentPart[];
  }>;
}

/**
 * Kontrak layanan analisis NLP / AI Triage agar mudah disubstitusi saat pengujian.
 */
export interface IAiTriageService {
  analyze(
    messageText: string,
    customerName: string,
    imageUrl?: string | null,
  ): Promise<AiTriageResult>;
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
 * Layanan AI Triage berbasis OOP yang mendukung DeepSeek (termasuk input gambar multimodal),
 * OpenAI, Gemini, OpenRouter, serta parser JSON aman dan structured mock fallback.
 */
export class AiTriageService implements IAiTriageService {
  constructor(private readonly config: AiTriageConfig) {}

  /**
   * Menganalisis teks pesan pelanggan (dan gambar opsional) menjadi klasifikasi terstruktur.
   */
  async analyze(
    messageText: string,
    customerName: string,
    imageUrl?: string | null,
  ): Promise<AiTriageResult> {
    if (this.config.provider === "mock" || !this.config.apiKey.trim()) {
      return this.analyzeWithHeuristicMock(messageText, customerName, "mock", imageUrl);
    }

    try {
      const rawResponse = await this.callExternalLlm(messageText, customerName, imageUrl);
      const label = imageUrl ? `${this.config.provider}:multimodal` : this.config.provider;
      return this.parseAiResponse(rawResponse, messageText, customerName, label);
    } catch {
      return this.analyzeWithHeuristicMock(
        messageText,
        customerName,
        `${this.config.provider}:fallback-mock`,
        imageUrl,
      );
    }
  }

  /**
   * Menyusun payload Chat Completions untuk DeepSeek (`https://api.deepseek.com/chat/completions`).
   * Jika `imageUrl` disertakan (URL http/https atau data URI base64), konten dikirim sebagai array multimodal.
   */
  buildDeepSeekPayload(
    messageText: string,
    customerName: string,
    imageUrl?: string | null,
  ): DeepSeekChatRequest {
    const prompt = this.buildTriagePrompt(messageText, customerName, Boolean(imageUrl));
    const userContent: string | MultimodalContentPart[] = imageUrl
      ? [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: imageUrl } },
        ]
      : prompt;

    return {
      model: this.config.model || "deepseek-flash",
      temperature: 0,
      stream: false,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Anda adalah sistem AI Incident Triage. Kembalikan hanya JSON valid sesuai skema tanpa teks tambahan.",
        },
        {
          role: "user",
          content: userContent,
        },
      ],
    };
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
   * Menyusun prompt terstruktur agar seluruh provider LLM menghasilkan format JSON seragam.
   */
  private buildTriagePrompt(
    messageText: string,
    customerName: string,
    hasImage: boolean,
  ): string {
    return [
      "Analisis keluhan/masukan pelanggan berikut dan kembalikan HANYA objek JSON valid tanpa penjelasan tambahan.",
      'Format wajib: {"category": "Bug/Technical Issue"|"Billing"|"Feature Request"|"General Inquiry", "sentiment": "Positive"|"Neutral"|"Negative", "urgency": "Low"|"Medium"|"High"|"Critical", "summary": "ringkasan actionable maksimal 2 kalimat"}',
      hasImage
        ? "Lampiran gambar/screenshot tersedia. Gunakan informasi visual dari gambar untuk memperkuat diagnosis error atau bukti transaksi."
        : "",
      `Pelanggan: ${customerName}`,
      `Pesan: ${messageText}`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  /**
   * Analyzer deterministik berbasis kata kunci yang berperan sebagai structured mock dan fallback aman.
   */
  private analyzeWithHeuristicMock(
    messageText: string,
    customerName: string,
    providerUsed: string,
    imageUrl?: string | null,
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

    const imageNote = imageUrl ? " Lampiran screenshot tersedia untuk verifikasi visual." : "";
    const summaryByCategory: Record<IncidentCategory, string> = {
      "Bug/Technical Issue": `${customerName} melaporkan kendala teknis: "${messageText.slice(0, 90)}". Segera reproduksi bug dan tindak lanjuti ke tim engineering.${imageNote}`,
      Billing: `${customerName} melaporkan isu penagihan atau transaksi. Verifikasi mutasi pembayaran dan konfirmasi status penyelesaian ke pelanggan.${imageNote}`,
      "Feature Request": `${customerName} mengajukan usulan pengembangan fitur baru. Catat kebutuhan ini ke backlog produk untuk evaluasi prioritas.${imageNote}`,
      "General Inquiry": `${customerName} menyampaikan pertanyaan umum terkait layanan. Berikan jawaban informatif sesuai panduan operasional.${imageNote}`,
    };

    return {
      category,
      sentiment,
      urgency,
      summary: limitToTwoSentences(summaryByCategory[category]),
      providerUsed: imageUrl && providerUsed === "mock" ? "mock:multimodal" : providerUsed,
    };
  }

  /**
   * Memanggil endpoint LLM eksternal (DeepSeek, OpenAI, OpenRouter, atau Gemini)
   * dengan dukungan multimodal image serta batas timeout ketat menggunakan AbortController.
   */
  private async callExternalLlm(
    messageText: string,
    customerName: string,
    imageUrl?: string | null,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      if (this.config.provider === "deepseek") {
        const baseUrl = (this.config.deepseekBaseUrl || "https://api.deepseek.com").replace(
          /\/$/,
          "",
        );
        const endpoint = `${baseUrl}/chat/completions`;
        const payload = this.buildDeepSeekPayload(messageText, customerName, imageUrl);

        let response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.config.apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        // Jika endpoint menolak part gambar (HTTP 400), otomatis fallback ke prompt teks DeepSeek
        if (!response.ok && response.status === 400 && imageUrl) {
          const textOnlyPayload = this.buildDeepSeekPayload(messageText, customerName, null);
          response = await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${this.config.apiKey}`,
            },
            body: JSON.stringify(textOnlyPayload),
            signal: controller.signal,
          });
        }

        if (!response.ok) {
          throw new Error(`DeepSeek HTTP ${response.status}`);
        }
        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        return data.choices?.[0]?.message?.content ?? "";
      }

      if (this.config.provider === "gemini") {
        const inlineImage = imageUrl
          ? await this.resolveGeminiInlineImage(imageUrl, controller.signal)
          : null;
        const prompt = this.buildTriagePrompt(messageText, customerName, Boolean(inlineImage));
        const parts: Array<Record<string, unknown>> = [{ text: prompt }];

        if (inlineImage) {
          parts.push({ inline_data: inlineImage });
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.config.model)}:generateContent?key=${encodeURIComponent(this.config.apiKey)}`;
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts }] }),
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

      const prompt = this.buildTriagePrompt(messageText, customerName, Boolean(imageUrl));
      const userContent: string | MultimodalContentPart[] = imageUrl
        ? [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: imageUrl } },
          ]
        : prompt;

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          temperature: 0,
          messages: [{ role: "user", content: userContent }],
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

  /**
   * Mengonversi `imageUrl` (baik data URI base64 maupun URL HTTP/HTTPS) menjadi objek
   * `inline_data` untuk Gemini API (maksimal 5MB). Mengembalikan `null` bila tidak valid/gagal diunduh.
   */
  private async resolveGeminiInlineImage(
    imageUrl: string,
    signal: AbortSignal,
  ): Promise<{ mime_type: string; data: string } | null> {
    if (imageUrl.startsWith("data:image/")) {
      const match = imageUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      return match ? { mime_type: match[1], data: match[2] } : null;
    }

    if (!/^https?:\/\//i.test(imageUrl)) {
      return null;
    }

    try {
      const imgResponse = await fetch(imageUrl, { signal });
      if (!imgResponse.ok) {
        return null;
      }
      const contentType = imgResponse.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
      if (!contentType.startsWith("image/")) {
        return null;
      }
      const buffer = Buffer.from(await imgResponse.arrayBuffer());
      if (buffer.byteLength === 0 || buffer.byteLength > 5 * 1024 * 1024) {
        return null;
      }
      return {
        mime_type: contentType,
        data: buffer.toString("base64"),
      };
    } catch {
      return null;
    }
  }
}
