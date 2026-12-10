import type {
  AiModelsState,
  AiProviderName,
  IncidentCategory,
  IncidentItem,
  IncidentMetrics,
  IncidentUrgency,
  PaginatedIncidentsResponse,
  SimulateWebhookPayload,
  SyncFilter,
} from "../types/incident";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:4000").replace(
  /\/$/,
  "",
);

/**
 * Helper pemanggilan HTTP JSON terpusat dengan ekstraksi pesan error backend.
 */
async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    data?: unknown;
  };

  if (!response.ok) {
    throw new Error(payload.message || `Permintaan gagal dengan status HTTP ${response.status}`);
  }

  return payload as T;
}

/**
 * Klien API terpusat untuk seluruh aksi dashboard operasional terhadap backend.
 */
export const incidentApi = {
  /** Mengambil daftar insiden terpaginasi dengan filter urgensi, kategori, status sync, dan kata kunci. */
  async listIncidents(params?: {
    urgency?: IncidentUrgency;
    category?: IncidentCategory;
    syncStatus?: Exclude<SyncFilter, "ALL">;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedIncidentsResponse> {
    const query = new URLSearchParams();
    if (params?.urgency) query.set("urgency", params.urgency);
    if (params?.category) query.set("category", params.category);
    if (params?.syncStatus) query.set("sync_status", params.syncStatus);
    if (params?.search?.trim()) query.set("search", params.search.trim());
    if (params?.page) query.set("page", String(params.page));
    if (params?.limit) query.set("limit", String(params.limit));
    const qs = query.toString() ? `?${query.toString()}` : "";
    return requestJson<PaginatedIncidentsResponse>(`/api/incidents${qs}`);
  },

  /** Mengambil ringkasan metrik total pesan, distribusi kategori, dan tiket prioritas tinggi. */
  async getMetrics(): Promise<IncidentMetrics> {
    const result = await requestJson<{ data: IncidentMetrics }>("/api/incidents/metrics");
    return result.data;
  },

  /** Mengubah kategori insiden secara manual oleh operator. */
  async overrideCategory(id: string, category: IncidentCategory): Promise<IncidentItem> {
    const result = await requestJson<{ data: IncidentItem }>(`/api/incidents/${id}/category`, {
      method: "PATCH",
      body: JSON.stringify({ category }),
    });
    return result.data;
  },

  /** Memicu ulang sinkronisasi Notion dan/atau WhatsApp untuk insiden tertentu. */
  async retrySync(
    id: string,
    target: "notion" | "whatsapp" | "all" = "all",
  ): Promise<IncidentItem> {
    const result = await requestJson<{ data: IncidentItem }>(`/api/incidents/${id}/retry-sync`, {
      method: "POST",
      body: JSON.stringify({ target }),
    });
    return result.data;
  },

  /** Mengirim payload webhook simulasi dari dashboard untuk pengujian cepat. */
  async sendWebhook(
    payload: SimulateWebhookPayload,
  ): Promise<{ idempotent: boolean; message: string; data: IncidentItem }> {
    return requestJson<{ idempotent: boolean; message: string; data: IncidentItem }>(
      "/api/webhooks/incoming-message",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },

  /** Mengambil daftar model AI tersedia beserta model yang sedang aktif (default DeepSeek). */
  async getAiModels(): Promise<AiModelsState> {
    const result = await requestJson<{ data: AiModelsState }>("/api/ai/models");
    return result.data;
  },

  /** Mengubah provider dan model AI aktif secara runtime dari pojok kanan dashboard. */
  async selectAiModel(
    provider: AiProviderName,
    model: string,
  ): Promise<{ provider: AiProviderName; model: string; hasApiKey: boolean }> {
    const result = await requestJson<{
      data: { provider: AiProviderName; model: string; hasApiKey: boolean };
    }>("/api/ai/model", {
      method: "PATCH",
      body: JSON.stringify({ provider, model }),
    });
    return result.data;
  },
};
