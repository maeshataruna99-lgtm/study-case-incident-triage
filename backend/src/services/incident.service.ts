import type { IncomingWebhookDto, ListIncidentsQueryDto, RetrySyncDto } from "../dtos/incident.dto";
import {
  requiresEscalation,
  type IncidentCategory,
  type IncidentEntity,
  type IncidentMetricsEntity,
  type UpdateSyncStateInput,
} from "../entities/incident.entity";
import {
  DuplicateMessageIdError,
  type IIncidentRepository,
  type PaginatedIncidentsResult,
} from "../repositories/incident.repository";
import { HttpError } from "../middlewares/error-handler.middleware";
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
  private readonly activeRetries = new Set<string>();

  constructor(
    private readonly repository: IIncidentRepository,
    private readonly aiTriageService: IAiTriageService,
    private readonly notionService: INotionSyncService,
    private readonly whatsappService: IWhatsAppReplyService,
    private readonly retryExecutor: RetryExecutor,
    private readonly allowFailureSimulation = true,
  ) {}

  /**
   * Memproses payload webhook masuk secara idempotent berdasarkan `message_id`.
   * Jika `message_id` sudah pernah diproses, mengembalikan record lama tanpa eskalasi ulang.
   */
  async processIncomingWebhook(dto: IncomingWebhookDto): Promise<ProcessWebhookResult> {
    if (
      !this.allowFailureSimulation &&
      (dto.simulate_failure?.notion !== undefined || dto.simulate_failure?.whatsapp !== undefined)
    ) {
      throw new HttpError(
        403,
        "Mode simulasi kegagalan (`simulate_failure`) dinonaktifkan oleh konfigurasi server.",
        undefined,
        "FEATURE_DISABLED",
      );
    }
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

    let created: IncidentEntity;
    try {
      created = await this.repository.create({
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
    } catch (err) {
      // Penanganan race condition (Prisma P2002 / DuplicateMessageIdError):
      // Jika dua request identik masuk bersamaan, ambil record pemenang dan kembalikan idempotent.
      if (err instanceof DuplicateMessageIdError) {
        const concurrentRecord = await this.repository.findByMessageId(dto.message_id);
        if (concurrentRecord) {
          return { incident: concurrentRecord, idempotent: true };
        }
      }
      throw err;
    }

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
   * Mengambil daftar insiden terpaginasi langsung dari lapisan repository (`skip`/`take`).
   */
  async listIncidents(filter: ListIncidentsQueryDto): Promise<PaginatedIncidentsResult> {
    return this.repository.findPaginated(
      {
        urgency: filter.urgency,
        category: filter.category,
        syncStatus: filter.sync_status,
        search: filter.search,
      },
      filter.page ?? 1,
      filter.limit ?? 10,
    );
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
   * Memicu ulang sinkronisasi Notion dan/atau WhatsApp secara idempotent & aman terhadap klik bersamaan.
   * Integrasi yang sudah `SUCCESS` atau sedang diproses oleh request paralel lain tidak dikirim ulang.
   */
  async retrySync(id: string, target: RetrySyncDto["target"]): Promise<IncidentEntity | null> {
    const incident = await this.repository.findById(id);
    if (!incident) {
      return null;
    }

    if (this.activeRetries.has(id)) {
      return incident;
    }

    this.activeRetries.add(id);
    try {
      return await this.runExternalIntegrations(incident, target);
    } finally {
      this.activeRetries.delete(id);
    }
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
