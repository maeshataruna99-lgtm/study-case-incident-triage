/**
 * Kontrak tipe data frontend yang selaras dengan DTO respons backend.
 */
export const INCIDENT_CATEGORIES = [
  "Bug/Technical Issue",
  "Billing",
  "Feature Request",
  "General Inquiry",
] as const;

export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number];

export const INCIDENT_URGENCIES = ["Critical", "High", "Medium", "Low"] as const;

export type IncidentUrgency = (typeof INCIDENT_URGENCIES)[number];

export type SyncStatus = "PENDING" | "SUCCESS" | "FAILED" | "SKIPPED";

export type SyncFilter = "ALL" | "FAILED" | "SUCCESS" | "SKIPPED";

export interface PaginatedIncidentsResponse {
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  data: IncidentItem[];
}

export type AiProviderName = "deepseek" | "openai" | "gemini" | "openrouter" | "mock";

export interface AiModelOption {
  id: string;
  provider: AiProviderName;
  model: string;
  label: string;
  multimodal: boolean;
}

export interface AiModelsState {
  provider: AiProviderName;
  model: string;
  hasApiKey: boolean;
  availableModels: AiModelOption[];
}

export interface IncidentItem {
  id: string;
  message_id: string;
  sender_phone: string;
  customer_name: string;
  message_text: string;
  image_url: string | null;
  timestamp: string;
  category: IncidentCategory;
  original_category: IncidentCategory;
  is_category_overridden: boolean;
  sentiment: "Positive" | "Neutral" | "Negative";
  urgency: IncidentUrgency;
  summary: string;
  ai_provider_used: string;
  integrations: {
    notion: {
      status: SyncStatus;
      ticket_id: string | null;
      last_error: string | null;
      retry_count: number;
    };
    whatsapp: {
      status: SyncStatus;
      message_ref: string | null;
      last_error: string | null;
      retry_count: number;
    };
  };
  created_at: string;
  updated_at: string;
}

export interface IncidentMetrics {
  totalMessages: number;
  highCriticalCount: number;
  failedSyncCount: number;
  categoryDistribution: Record<IncidentCategory, number>;
  urgencyDistribution: Record<IncidentUrgency, number>;
}

export interface SimulateWebhookPayload {
  message_id: string;
  sender_phone: string;
  customer_name: string;
  message_text: string;
  image_url?: string;
  timestamp: string;
  simulate_failure?: {
    notion?: "429" | "500" | "timeout";
    whatsapp?: "429" | "500" | "timeout";
  };
}
