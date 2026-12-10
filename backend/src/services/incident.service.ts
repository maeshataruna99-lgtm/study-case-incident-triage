import type { IncomingWebhookDto, ListIncidentsQueryDto, RetrySyncDto } from "../dtos/incident.dto";
import {
  requiresEscalation,
  type IncidentCategory,
  type IncidentEntity,
  type IncidentMetricsEntity,
  type UpdateSyncStateInput,
} from "../entities/incident.entity";
import type {
  IIncidentRepository,
  PaginatedIncidentsResult,
} from "../repositories/incident.repository";
import type { IAiTriageService } from "./ai-triage.service";
import type {
  FailureSimulationMode,
  INotionSyncService,
  IWhatsAppReplyService,
} from "./integrations.service";
import type { RetryExecutor } from "./retry.service";

/**
 * Hasil pemrosesan webhook masuk beserta penanda idempotency.
 */
export interface ProcessWebhookResult {
  incident: IncidentEntity;
  idempotent: boolean;
}

/**
 * Service utama orkestrasi Incident Triage berbasis OOP.
 * Mengelola idempotency webhook, pipeline AI Triage, eskalasi pihak ketiga,
 * manual override kategori, dan re-trigger sinkronisasi yang gagal.
 */
export class IncidentService {
  constructor(
    private readonly repository: IIncidentRepository,
    private readonly aiTriageService: IAiTriageService,
    private readonly notionService: INotionSyncService,
    private readonly whatsappService: IWhatsAppReplyService,
    private readonly retryExecutor: RetryExecutor,
  ) {}

  /**
   * Memproses payload webhook masuk secara idempotent berdasarkan `message_id`.
   * Jika `message_id` sudah pernah diproses, mengembalikan record lama tanpa eskalasi ulang.
   */
  async processIncomingWebhook(dto: IncomingWebhookDto): Promise<ProcessWebhookResult> {
    const existing = await this.repository.findByMessageId(dto.message_id);
    if (existing) {
      return { incident: existing, idempotent: true };
    }

    const triage = await this.aiTriageService.analyze(
      dto.message_text,
      dto.customer_name,
      dto.image_url,
    );
    const shouldEscalate = requiresEscalation(triage.urgency);

    const created = await this.repository.create({
      messageId: dto.message_id,
      senderPhone: dto.sender_phone,
      customerName: dto.customer_name,
      messageText: dto.message_text,
      imageUrl: dto.image_url ?? null,
      receivedAt: new Date(dto.timestamp),
      rawPayload: dto as unknown as Record<string, unknown>,
      category: triage.category,
      originalCategory: triage.category,
      sentiment: triage.sentiment,
      urgency: triage.urgency,
      summary: triage.summary,
      aiProviderUsed: triage.providerUsed,
      notionSyncStatus: shouldEscalate ? "PENDING" : "SKIPPED",
      whatsappSyncStatus: shouldEscalate ? "PENDING" : "SKIPPED",
    });

    if (!shouldEscalate) {
      return { incident: created, idempotent: false };
    }

    const synced = await this.runExternalIntegrations(created, "all", {
      notion: dto.simulate_failure?.notion,
      whatsapp: dto.simulate_failure?.whatsapp,
    });

    return { incident: synced, idempotent: false };
  }

  /**
   * Mengambil daftar insiden dengan filter urgensi, kategori, status sync, pencarian, dan pagination.
   */
  async listIncidents(filter: ListIncidentsQueryDto): Promise<PaginatedIncidentsResult> {
    const allMatching = await this.repository.findAll({
      urgency: filter.urgency,
      category: filter.category,
      syncStatus: filter.sync_status,
      search: filter.search,
    });

    const total = allMatching.length;
    const limit = filter.limit ?? 10;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(filter.page ?? 1, totalPages);
    const start = (page - 1) * limit;

    return {
      items: allMatching.slice(start, start + limit),
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Mengambil ringkasan metrik operasional untuk dashboard monitoring.
   */
  async getMetrics(): Promise<IncidentMetricsEntity> {
    return this.repository.getMetrics();
  }

  /**
   * Mengubah kategori insiden secara manual oleh tim operasional.
   */
  async overrideCategory(id: string, category: IncidentCategory): Promise<IncidentEntity | null> {
    return this.repository.updateCategory(id, category);
  }

  /**
   * Memicu ulang sinkronisasi Notion dan/atau WhatsApp secara idempotent.
   * Integrasi yang sudah berstatus `SUCCESS` tidak akan dikirim ulang.
   */
  async retrySync(id: string, target: RetrySyncDto["target"]): Promise<IncidentEntity | null> {
    const incident = await this.repository.findById(id);
    if (!incident) {
      return null;
    }

    return this.runExternalIntegrations(incident, target);
  }

  /**
   * Menjalankan sinkronisasi Notion dan WhatsApp secara paralel dengan RetryExecutor
   * lalu memperbarui status hasilnya pada repository.
   */
  private async runExternalIntegrations(
    incident: IncidentEntity,
    target: RetrySyncDto["target"],
    simulateFailure?: { notion?: FailureSimulationMode; whatsapp?: FailureSimulationMode },
  ): Promise<IncidentEntity> {
    const runNotion =
      (target === "all" || target === "notion") && incident.notionSyncStatus !== "SUCCESS";
    const runWhatsapp =
      (target === "all" || target === "whatsapp") && incident.whatsappSyncStatus !== "SUCCESS";

    const [notionOutcome, whatsappOutcome] = await Promise.all([
      runNotion
        ? this.retryExecutor.execute(() =>
            this.notionService.createIncidentTicket(incident, simulateFailure?.notion),
          )
        : Promise.resolve(null),
      runWhatsapp
        ? this.retryExecutor.execute(() =>
            this.whatsappService.sendAutoReply(incident, simulateFailure?.whatsapp),
          )
        : Promise.resolve(null),
    ]);

    const patch: UpdateSyncStateInput = {};

    if (notionOutcome) {
      patch.notionRetryCount = incident.notionRetryCount + notionOutcome.attempts;
      if (notionOutcome.success && notionOutcome.data) {
        patch.notionSyncStatus = "SUCCESS";
        patch.notionTicketId = notionOutcome.data.ticketId;
        patch.notionLastError = null;
      } else {
        patch.notionSyncStatus = "FAILED";
        patch.notionLastError = notionOutcome.error;
      }
    }

    if (whatsappOutcome) {
      patch.whatsappRetryCount = incident.whatsappRetryCount + whatsappOutcome.attempts;
      if (whatsappOutcome.success && whatsappOutcome.data) {
        patch.whatsappSyncStatus = "SUCCESS";
        patch.whatsappMessageRef = whatsappOutcome.data.messageRef;
        patch.whatsappLastError = null;
      } else {
        patch.whatsappSyncStatus = "FAILED";
        patch.whatsappLastError = whatsappOutcome.error;
      }
    }

    if (Object.keys(patch).length === 0) {
      return incident;
    }

    const updated = await this.repository.updateSyncState(incident.id, patch);
    return updated ?? incident;
  }
}
