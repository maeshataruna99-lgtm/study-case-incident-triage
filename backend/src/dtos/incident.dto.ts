import { z } from "zod";
import {
  INCIDENT_CATEGORIES,
  INCIDENT_SENTIMENTS,
  INCIDENT_URGENCIES,
  type IncidentEntity,
} from "../entities/incident.entity";

/**
 * Skema DTO validasi payload webhook masuk (`POST /api/webhooks/incoming-message`).
 * Field opsional `simulate_failure` hanya dipakai untuk menguji skenario retry/error handling.
 */
export const incomingWebhookSchema = z.object({
  message_id: z
    .string({ required_error: "message_id wajib diisi" })
    .trim()
    .min(3, "message_id minimal 3 karakter")
    .max(100, "message_id maksimal 100 karakter"),
  sender_phone: z
    .string({ required_error: "sender_phone wajib diisi" })
    .trim()
    .regex(/^\+?[0-9]{8,16}$/, "Format sender_phone tidak valid (gunakan E.164 seperti +62812...)"),
  customer_name: z
    .string({ required_error: "customer_name wajib diisi" })
    .trim()
    .min(1, "customer_name wajib diisi")
    .max(120, "customer_name maksimal 120 karakter"),
  message_text: z
    .string({ required_error: "message_text wajib diisi" })
    .trim()
    .min(1, "message_text tidak boleh kosong")
    .max(4000, "message_text maksimal 4000 karakter"),
  image_url: z
    .string()
    .trim()
    .max(2_800_000, "Ukuran lampiran image_url maksimal 2MB")
    .refine(
      (value) =>
        /^https?:\/\/.+/i.test(value) ||
        /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value),
      {
        message: "image_url harus berupa URL http(s) valid atau data URI image base64",
      },
    )
    .optional(),
  timestamp: z
    .string({ required_error: "timestamp wajib diisi" })
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: "timestamp harus berupa tanggal ISO-8601 yang valid",
    }),
  simulate_failure: z
    .object({
      notion: z.enum(["429", "500", "timeout"]).optional(),
      whatsapp: z.enum(["429", "500", "timeout"]).optional(),
    })
    .optional(),
});

export type IncomingWebhookDto = z.infer<typeof incomingWebhookSchema>;

/**
 * Skema validasi ketat terhadap output JSON dari model AI Triage.
 */
export const aiTriageOutputSchema = z.object({
  category: z.enum(INCIDENT_CATEGORIES),
  sentiment: z.enum(INCIDENT_SENTIMENTS),
  urgency: z.enum(INCIDENT_URGENCIES),
  summary: z.string().trim().min(5).max(500),
});

export type AiTriageOutputDto = z.infer<typeof aiTriageOutputSchema>;

/**
 * Skema DTO untuk manual override kategori oleh tim operasional.
 */
export const overrideCategorySchema = z.object({
  category: z.enum(INCIDENT_CATEGORIES),
});

export type OverrideCategoryDto = z.infer<typeof overrideCategorySchema>;

/**
 * Skema DTO untuk memicu ulang sinkronisasi eksternal yang gagal.
 */
export const retrySyncSchema = z.object({
  target: z.enum(["notion", "whatsapp", "all"]).default("all"),
});

export type RetrySyncDto = z.infer<typeof retrySyncSchema>;

/**
 * Skema filter query string dan pagination pada endpoint daftar insiden (`GET /api/incidents`).
 */
export const listIncidentsQuerySchema = z.object({
  urgency: z.enum(INCIDENT_URGENCIES).optional(),
  category: z.enum(INCIDENT_CATEGORIES).optional(),
  sync_status: z.enum(["FAILED", "SUCCESS", "SKIPPED"]).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type ListIncidentsQueryDto = z.infer<typeof listIncidentsQuerySchema>;

/**
 * Bentuk response DTO standar untuk satu insiden yang dikirim ke frontend.
 */
export interface IncidentResponseDto {
  id: string;
  message_id: string;
  sender_phone: string;
  customer_name: string;
  message_text: string;
  image_url: string | null;
  timestamp: string;
  category: string;
  original_category: string;
  is_category_overridden: boolean;
  sentiment: string;
  urgency: string;
  summary: string;
  ai_provider_used: string;
  integrations: {
    notion: {
      status: string;
      ticket_id: string | null;
      last_error: string | null;
      retry_count: number;
    };
    whatsapp: {
      status: string;
      message_ref: string | null;
      last_error: string | null;
      retry_count: number;
    };
  };
  created_at: string;
  updated_at: string;
}

/**
 * Memetakan IncidentEntity domain ke struktur IncidentResponseDto untuk lapisan HTTP.
 */
export function toIncidentResponseDto(entity: IncidentEntity): IncidentResponseDto {
  return {
    id: entity.id,
    message_id: entity.messageId,
    sender_phone: entity.senderPhone,
    customer_name: entity.customerName,
    message_text: entity.messageText,
    image_url: entity.imageUrl,
    timestamp: entity.receivedAt.toISOString(),
    category: entity.category,
    original_category: entity.originalCategory,
    is_category_overridden: entity.isCategoryOverridden,
    sentiment: entity.sentiment,
    urgency: entity.urgency,
    summary: entity.summary,
    ai_provider_used: entity.aiProviderUsed,
    integrations: {
      notion: {
        status: entity.notionSyncStatus,
        ticket_id: entity.notionTicketId,
        last_error: entity.notionLastError,
        retry_count: entity.notionRetryCount,
      },
      whatsapp: {
        status: entity.whatsappSyncStatus,
        message_ref: entity.whatsappMessageRef,
        last_error: entity.whatsappLastError,
        retry_count: entity.whatsappRetryCount,
      },
    },
    created_at: entity.createdAt.toISOString(),
    updated_at: entity.updatedAt.toISOString(),
  };
}
