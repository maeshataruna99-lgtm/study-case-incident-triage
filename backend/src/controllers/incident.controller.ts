import type { NextFunction, Request, Response } from "express";
import {
  incomingWebhookSchema,
  listIncidentsQuerySchema,
  overrideCategorySchema,
  retrySyncSchema,
  toIncidentResponseDto,
} from "../dtos/incident.dto";
import { HttpError } from "../middlewares/error-handler.middleware";
import type { IncidentService } from "../services/incident.service";

/**
 * Controller HTTP MVC untuk endpoint webhook dan manajemen insiden.
 * Hanya memvalidasi DTO, memanggil IncidentService, dan memformat respons JSON.
 */
export class IncidentController {
  constructor(private readonly incidentService: IncidentService) {}

  /**
   * `POST /api/webhooks/incoming-message`
   * Menerima pesan pelanggan baru, menjalankan AI Triage, dan eskalasi bila perlu.
   */
  handleIncomingWebhook = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const payload = incomingWebhookSchema.parse(req.body);
      const result = await this.incidentService.processIncomingWebhook(payload);

      res.status(result.idempotent ? 200 : 201).json({
        message: result.idempotent
          ? "Pesan sudah pernah diproses sebelumnya (idempotent)."
          : "Pesan berhasil diterima dan dianalisis.",
        idempotent: result.idempotent,
        data: toIncidentResponseDto(result.incident),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * `GET /api/incidents`
   * Mengembalikan daftar insiden terurut terbaru dengan opsi filter urgensi/kategori/pencarian.
   */
  listIncidents = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = listIncidentsQuerySchema.parse(req.query);
      const result = await this.incidentService.listIncidents(query);

      res.status(200).json({
        total: result.total,
        page: result.page,
        limit: result.limit,
        total_pages: result.totalPages,
        data: result.items.map(toIncidentResponseDto),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * `GET /api/incidents/metrics`
   * Mengembalikan ringkasan metrik operasional untuk kartu overview dashboard.
   */
  getMetrics = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const metrics = await this.incidentService.getMetrics();
      res.status(200).json({ data: metrics });
    } catch (error) {
      next(error);
    }
  };

  /**
   * `PATCH /api/incidents/:id/category`
   * Mengubah kategori insiden secara manual oleh tim operasional.
   */
  overrideCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { category } = overrideCategorySchema.parse(req.body);
      const incidentId = String(req.params.id);
      const updated = await this.incidentService.overrideCategory(incidentId, category);

      if (!updated) {
        throw new HttpError(404, `Insiden dengan id '${incidentId}' tidak ditemukan.`);
      }

      res.status(200).json({
        message: "Kategori insiden berhasil diperbarui.",
        data: toIncidentResponseDto(updated),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * `POST /api/incidents/:id/retry-sync`
   * Memicu ulang sinkronisasi Notion dan/atau WhatsApp untuk insiden yang gagal.
   */
  retrySync = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { target } = retrySyncSchema.parse(req.body ?? {});
      const incidentId = String(req.params.id);
      const updated = await this.incidentService.retrySync(incidentId, target);

      if (!updated) {
        throw new HttpError(404, `Insiden dengan id '${incidentId}' tidak ditemukan.`);
      }

      res.status(200).json({
        message: "Proses sinkronisasi ulang selesai dieksekusi.",
        data: toIncidentResponseDto(updated),
      });
    } catch (error) {
      next(error);
    }
  };
}
