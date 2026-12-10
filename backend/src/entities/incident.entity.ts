/**
 * Daftar kategori insiden resmi sesuai kontrak AI Triage.
 */
export const INCIDENT_CATEGORIES = [
  "Bug/Technical Issue",
  "Billing",
  "Feature Request",
  "General Inquiry",
] as const;

export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number];

/**
 * Daftar sentimen pesan pelanggan hasil analisis NLP.
 */
export const INCIDENT_SENTIMENTS = ["Positive", "Neutral", "Negative"] as const;

export type IncidentSentiment = (typeof INCIDENT_SENTIMENTS)[number];

/**
 * Tingkat urgensi insiden dari rendah hingga kritis.
 */
export const INCIDENT_URGENCIES = ["Low", "Medium", "High", "Critical"] as const;

export type IncidentUrgency = (typeof INCIDENT_URGENCIES)[number];

/**
 * Status eksekusi integrasi eksternal (Notion & WhatsApp).
 */
export const SYNC_STATUSES = ["PENDING", "SUCCESS", "FAILED", "SKIPPED"] as const;

export type SyncStatus = (typeof SYNC_STATUSES)[number];

/**
 * Hasil analisis terstruktur dari layanan AI Triage.
 */
export interface AiTriageResult {
  category: IncidentCategory;
  sentiment: IncidentSentiment;
  urgency: IncidentUrgency;
  summary: string;
  providerUsed: string;
}

/**
 * Representasi domain Entity untuk satu tiket insiden pelanggan.
 */
export interface IncidentEntity {
  id: string;
  messageId: string;
  senderPhone: string;
  customerName: string;
  messageText: string;
  imageUrl: string | null;
  receivedAt: Date;
  rawPayload: Record<string, unknown>;
  category: IncidentCategory;
  originalCategory: IncidentCategory;
  isCategoryOverridden: boolean;
  sentiment: IncidentSentiment;
  urgency: IncidentUrgency;
  summary: string;
  aiProviderUsed: string;
  notionSyncStatus: SyncStatus;
  notionTicketId: string | null;
  notionLastError: string | null;
  notionRetryCount: number;
  whatsappSyncStatus: SyncStatus;
  whatsappMessageRef: string | null;
  whatsappLastError: string | null;
  whatsappRetryCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Data yang dibutuhkan untuk membuat record insiden baru di penyimpanan.
 */
export interface CreateIncidentInput {
  messageId: string;
  senderPhone: string;
  customerName: string;
  messageText: string;
  imageUrl?: string | null;
  receivedAt: Date;
  rawPayload: Record<string, unknown>;
  category: IncidentCategory;
  originalCategory: IncidentCategory;
  sentiment: IncidentSentiment;
  urgency: IncidentUrgency;
  summary: string;
  aiProviderUsed: string;
  notionSyncStatus: SyncStatus;
  whatsappSyncStatus: SyncStatus;
}

/**
 * Pembaruan parsial status sinkronisasi integrasi eksternal (Notion / WhatsApp).
 */
export interface UpdateSyncStateInput {
  notionSyncStatus?: SyncStatus;
  notionTicketId?: string | null;
  notionLastError?: string | null;
  notionRetryCount?: number;
  whatsappSyncStatus?: SyncStatus;
  whatsappMessageRef?: string | null;
  whatsappLastError?: string | null;
  whatsappRetryCount?: number;
}

/**
 * Agregasi metrik operasional untuk dashboard pemantauan.
 */
export interface IncidentMetricsEntity {
  totalMessages: number;
  highCriticalCount: number;
  failedSyncCount: number;
  categoryDistribution: Record<IncidentCategory, number>;
  urgencyDistribution: Record<IncidentUrgency, number>;
}

/**
 * Menentukan apakah urgensi insiden wajib memicu eskalasi ke Notion dan WhatsApp.
 */
export function requiresEscalation(urgency: IncidentUrgency): boolean {
  return urgency === "High" || urgency === "Critical";
}
