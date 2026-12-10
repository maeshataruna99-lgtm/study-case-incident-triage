import crypto from "node:crypto";
import type { IncidentEntity } from "../entities/incident.entity";
import { ExternalApiError } from "./retry.service";

export type FailureSimulationMode = "429" | "500" | "timeout";

/**
 * Kontrak klien integrasi Notion untuk pembuatan tiket insiden.
 */
export interface INotionSyncService {
  createIncidentTicket(
    incident: IncidentEntity,
    simulateFailure?: FailureSimulationMode,
  ): Promise<{ ticketId: string }>;
}

/**
 * Kontrak klien integrasi WhatsApp untuk pengiriman balasan otomatis ke pelanggan.
 */
export interface IWhatsAppReplyService {
  sendAutoReply(
    incident: IncidentEntity,
    simulateFailure?: FailureSimulationMode,
  ): Promise<{ messageRef: string }>;
}

/**
 * Membangkitkan ExternalApiError sesuai skenario kegagalan yang disimulasikan.
 */
function buildSimulatedError(serviceName: string, mode: FailureSimulationMode): ExternalApiError {
  if (mode === "429") {
    return new ExternalApiError(`HTTP 429: ${serviceName} API rate limit exceeded`, 429, true);
  }
  if (mode === "timeout") {
    return new ExternalApiError(`HTTP 504: ${serviceName} request timeout`, 504, true);
  }
  return new ExternalApiError(`HTTP 500: ${serviceName} upstream internal server error`, 500, true);
}

/**
 * Layanan simulasi sinkronisasi tiket insiden ke Notion Workspace.
 */
export class NotionSyncService implements INotionSyncService {
  constructor(private readonly mockFailRate = 0) {}

  /**
   * Membuat tiket insiden di Notion (mock) untuk insiden berurgensi High/Critical.
   */
  async createIncidentTicket(
    incident: IncidentEntity,
    simulateFailure?: FailureSimulationMode,
  ): Promise<{ ticketId: string }> {
    if (simulateFailure) {
      throw buildSimulatedError("Notion", simulateFailure);
    }

    if (this.mockFailRate > 0 && Math.random() < this.mockFailRate) {
      throw buildSimulatedError("Notion", "429");
    }

    const suffix = crypto.createHash("sha1").update(incident.messageId).digest("hex").slice(0, 6);
    return { ticketId: `NTN-${suffix.toUpperCase()}` };
  }
}

/**
 * Layanan simulasi pengiriman balasan otomatis WhatsApp ke nomor pelanggan.
 */
export class WhatsAppReplyService implements IWhatsAppReplyService {
  constructor(private readonly mockFailRate = 0) {}

  /**
   * Mengirim pesan auto-reply WhatsApp (mock) sebagai konfirmasi penanganan insiden prioritas tinggi.
   */
  async sendAutoReply(
    incident: IncidentEntity,
    simulateFailure?: FailureSimulationMode,
  ): Promise<{ messageRef: string }> {
    if (simulateFailure) {
      throw buildSimulatedError("WhatsApp", simulateFailure);
    }

    if (this.mockFailRate > 0 && Math.random() < this.mockFailRate) {
      throw buildSimulatedError("WhatsApp", "500");
    }

    const suffix = crypto.createHash("sha1").update(incident.messageId).digest("hex").slice(0, 6);
    return { messageRef: `WA-${suffix.toUpperCase()}` };
  }
}
