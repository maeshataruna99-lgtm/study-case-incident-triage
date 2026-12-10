import request from "supertest";
import { createApp } from "../backend/src/app";
import { InMemoryIncidentRepository } from "../backend/src/repositories/incident.repository";
import { AiTriageService } from "../backend/src/services/ai-triage.service";
import {
  NotionSyncService,
  WhatsAppReplyService,
} from "../backend/src/services/integrations.service";
import {
  ExternalApiError,
  RetryExecutor,
  isRetryableError,
} from "../backend/src/services/retry.service";

/**
 * Pengujian skenario error handling, exponential backoff retry, dan manual re-trigger
 * ketika API eksternal (Notion / WhatsApp) mengalami HTTP 429, 500, atau timeout.
 */
describe("External Integration Retry & Fallback", () => {
  it("mencatat status FAILED setelah retry habis pada HTTP 429/500 lalu pulih saat retry manual", async () => {
    const repository = new InMemoryIncidentRepository();
    const aiTriageService = new AiTriageService({
      provider: "mock",
      apiKey: "",
      model: "mock",
      timeoutMs: 1000,
    });
    const notionService = new NotionSyncService(0);
    const whatsappService = new WhatsAppReplyService(0);
    const retryExecutor = new RetryExecutor({ maxAttempts: 3, baseDelayMs: 10 });

    const notionSpy = jest.spyOn(notionService, "createIncidentTicket");
    const whatsappSpy = jest.spyOn(whatsappService, "sendAutoReply");

    const app = createApp({
      repository,
      aiTriageService,
      notionService,
      whatsappService,
      retryExecutor,
    });

    // 1. Kirim webhook dengan simulasi HTTP 429 pada Notion dan timeout pada WhatsApp
    const webhookRes = await request(app)
      .post("/api/webhooks/incoming-message")
      .send({
        message_id: "MSG-FAIL-01",
        sender_phone: "+6281198765432",
        customer_name: "Siti Rahmawati",
        message_text: "Aplikasi force close saat saya klik tombol bayar!",
        timestamp: "2026-11-30T10:18:00Z",
        simulate_failure: {
          notion: "429",
          whatsapp: "timeout",
        },
      });

    expect(webhookRes.status).toBe(201);
    expect(webhookRes.body.data.integrations.notion.status).toBe("FAILED");
    expect(webhookRes.body.data.integrations.notion.retry_count).toBe(3);
    expect(webhookRes.body.data.integrations.notion.last_error).toContain("HTTP 429");

    expect(webhookRes.body.data.integrations.whatsapp.status).toBe("FAILED");
    expect(webhookRes.body.data.integrations.whatsapp.retry_count).toBe(3);
    expect(webhookRes.body.data.integrations.whatsapp.last_error).toContain("timeout");
    expect(notionSpy).toHaveBeenCalledTimes(3);
    expect(whatsappSpy).toHaveBeenCalledTimes(3);

    // 2. Operator memicu retry manual dan kedua integrasi pulih menjadi SUCCESS
    const incidentId = webhookRes.body.data.id as string;
    const retryRes = await request(app)
      .post(`/api/incidents/${incidentId}/retry-sync`)
      .send({ target: "all" });

    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.integrations.notion.status).toBe("SUCCESS");
    expect(retryRes.body.data.integrations.notion.ticket_id).toMatch(/^NTN-/);
    expect(retryRes.body.data.integrations.whatsapp.status).toBe("SUCCESS");
    expect(retryRes.body.data.integrations.whatsapp.message_ref).toMatch(/^WA-/);

    // 3. Memanggil retry lagi pada integrasi yang sudah SUCCESS bersifat idempotent (tidak kirim ulang)
    const callsBefore = notionSpy.mock.calls.length;
    const waCallsBefore = whatsappSpy.mock.calls.length;

    const idempotentRetry = await request(app)
      .post(`/api/incidents/${incidentId}/retry-sync`)
      .send({ target: "all" });

    expect(idempotentRetry.status).toBe(200);
    expect(notionSpy).toHaveBeenCalledTimes(callsBefore);
    expect(whatsappSpy).toHaveBeenCalledTimes(waCallsBefore);
  });

  it("tidak mengulang (no-retry) untuk error permanen seperti HTTP 400, 401, atau error konfigurasi", async () => {
    const executor = new RetryExecutor({ maxAttempts: 3, baseDelayMs: 5 });

    const badRequestOp = jest.fn(async () => {
      throw new ExternalApiError("HTTP 400: Invalid payload", 400, false);
    });
    const unauthorizedOp = jest.fn(async () => {
      throw new ExternalApiError("HTTP 401: Unauthorized", 401, true);
    });
    const configErrorOp = jest.fn(async () => {
      throw new Error("Invalid Notion database ID configuration");
    });

    const res400 = await executor.execute(badRequestOp);
    const res401 = await executor.execute(unauthorizedOp);
    const resConfig = await executor.execute(configErrorOp);

    expect(res400.success).toBe(false);
    expect(res400.attempts).toBe(1);
    expect(badRequestOp).toHaveBeenCalledTimes(1);

    expect(res401.success).toBe(false);
    expect(res401.attempts).toBe(1);
    expect(unauthorizedOp).toHaveBeenCalledTimes(1);

    expect(resConfig.success).toBe(false);
    expect(resConfig.attempts).toBe(1);
    expect(configErrorOp).toHaveBeenCalledTimes(1);

    expect(isRetryableError(new ExternalApiError("Rate limit", 429, true))).toBe(true);
    expect(isRetryableError(new ExternalApiError("Bad gateway", 502, true))).toBe(true);
    expect(isRetryableError(new ExternalApiError("Forbidden", 403, true))).toBe(false);
  });

  it("mengenali network error transient di dalam error.cause.code (Node.js fetch/undici)", () => {
    const fetchTimeoutErr = Object.assign(new TypeError("fetch failed"), {
      cause: { code: "UND_ERR_CONNECT_TIMEOUT" },
    });
    const fetchResetErr = Object.assign(new TypeError("fetch failed"), {
      cause: { code: "ECONNRESET" },
    });
    const nonTransientCause = Object.assign(new TypeError("fetch failed"), {
      cause: { code: "ERR_INVALID_URL" },
    });

    expect(isRetryableError(fetchTimeoutErr)).toBe(true);
    expect(isRetryableError(fetchResetErr)).toBe(true);
    expect(isRetryableError(nonTransientCause)).toBe(false);
  });

  it("mencegah duplikasi pemanggilan saat dua operator menekan retry secara bersamaan", async () => {
    const repository = new InMemoryIncidentRepository();
    const aiTriageService = new AiTriageService({
      provider: "mock",
      apiKey: "",
      model: "mock",
      timeoutMs: 1000,
    });
    const notionService = new NotionSyncService(0);
    const whatsappService = new WhatsAppReplyService(0);
    const retryExecutor = new RetryExecutor({ maxAttempts: 1, baseDelayMs: 5 });

    const app = createApp({
      repository,
      aiTriageService,
      notionService,
      whatsappService,
      retryExecutor,
    });

    const created = await request(app)
      .post("/api/webhooks/incoming-message")
      .send({
        message_id: "MSG-CONCURRENT-RETRY-01",
        sender_phone: "+6281198765432",
        customer_name: "Siti Rahmawati",
        message_text: "Aplikasi force close saat saya klik tombol bayar!",
        timestamp: "2026-11-30T10:18:00Z",
        simulate_failure: { notion: "500" },
      });

    const incidentId = created.body.data.id as string;
    const notionSpy = jest.spyOn(notionService, "createIncidentTicket").mockImplementation(
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
        return { ticketId: "NTN-CONCURRENT-OK" };
      },
    );

    const [retryA, retryB] = await Promise.all([
      request(app).post(`/api/incidents/${incidentId}/retry-sync`).send({ target: "notion" }),
      request(app).post(`/api/incidents/${incidentId}/retry-sync`).send({ target: "notion" }),
    ]);

    expect(retryA.status).toBe(200);
    expect(retryB.status).toBe(200);
    expect(notionSpy).toHaveBeenCalledTimes(1);
  });
});
