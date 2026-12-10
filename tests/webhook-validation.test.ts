import request from "supertest";
import { createApp } from "../backend/src/app";
import { InMemoryIncidentRepository } from "../backend/src/repositories/incident.repository";
import { AiTriageService } from "../backend/src/services/ai-triage.service";
import {
  NotionSyncService,
  WhatsAppReplyService,
} from "../backend/src/services/integrations.service";
import { RetryExecutor } from "../backend/src/services/retry.service";

/**
 * Pengujian validasi payload webhook, idempotency berbasis `message_id`,
 * serta aksi manual override kategori pada REST API.
 */
describe("Webhook Validation & Idempotency", () => {
  function setupTestApp() {
    const repository = new InMemoryIncidentRepository();
    const aiTriageService = new AiTriageService({
      provider: "mock",
      apiKey: "",
      model: "mock",
      timeoutMs: 1000,
    });
    const notionService = new NotionSyncService(0);
    const whatsappService = new WhatsAppReplyService(0);
    const retryExecutor = new RetryExecutor({ maxAttempts: 2, baseDelayMs: 10 });

    const notionSpy = jest.spyOn(notionService, "createIncidentTicket");
    const whatsappSpy = jest.spyOn(whatsappService, "sendAutoReply");
    const aiSpy = jest.spyOn(aiTriageService, "analyze");

    const app = createApp({
      repository,
      aiTriageService,
      notionService,
      whatsappService,
      retryExecutor,
    });

    return { app, repository, notionSpy, whatsappSpy, aiSpy };
  }

  it("menerima payload valid berurgensi Critical dan memicu Notion serta WhatsApp", async () => {
    const { app, notionSpy, whatsappSpy } = setupTestApp();

    const response = await request(app).post("/api/webhooks/incoming-message").send({
      message_id: "MSG-2026-001",
      sender_phone: "+6281234567890",
      customer_name: "Budi Santoso",
      message_text: "Aplikasi selalu force close saat saya klik tombol bayar!",
      timestamp: "2026-11-30T10:00:00Z",
    });

    expect(response.status).toBe(201);
    expect(response.body.idempotent).toBe(false);
    expect(response.body.data.category).toBe("Bug/Technical Issue");
    expect(response.body.data.urgency).toBe("Critical");
    expect(response.body.data.integrations.notion.status).toBe("SUCCESS");
    expect(response.body.data.integrations.whatsapp.status).toBe("SUCCESS");
    expect(notionSpy).toHaveBeenCalledTimes(1);
    expect(whatsappSpy).toHaveBeenCalledTimes(1);
  });

  it("menolak payload tidak valid dengan HTTP 400 VALIDATION_ERROR", async () => {
    const { app } = setupTestApp();

    const response = await request(app).post("/api/webhooks/incoming-message").send({
      message_id: "X",
      sender_phone: "bukan-nomor",
      customer_name: "",
      message_text: "",
      timestamp: "tanggal-salah",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
    expect(Array.isArray(response.body.details)).toBe(true);
    expect(response.body.details.length).toBeGreaterThanOrEqual(4);
  });

  it("menjamin idempotency jika message_id yang sama dikirim berulang kali", async () => {
    const { app, repository, notionSpy, whatsappSpy, aiSpy } = setupTestApp();

    const payload = {
      message_id: "MSG-IDEMPOTENT-01",
      sender_phone: "+6281234567890",
      customer_name: "Budi Santoso",
      message_text: "Aplikasi selalu force close saat saya klik tombol bayar!",
      timestamp: "2026-11-30T10:00:00Z",
    };

    const first = await request(app).post("/api/webhooks/incoming-message").send(payload);
    const second = await request(app).post("/api/webhooks/incoming-message").send(payload);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.idempotent).toBe(true);
    expect(second.body.data.id).toBe(first.body.data.id);

    const allRecords = await repository.findAll();
    expect(allRecords).toHaveLength(1);
    expect(aiSpy).toHaveBeenCalledTimes(1);
    expect(notionSpy).toHaveBeenCalledTimes(1);
    expect(whatsappSpy).toHaveBeenCalledTimes(1);
  });

  it("mendukung manual override kategori dan mencatat penanda override", async () => {
    const { app } = setupTestApp();

    const created = await request(app).post("/api/webhooks/incoming-message").send({
      message_id: "MSG-OVERRIDE-01",
      sender_phone: "+6281355667788",
      customer_name: "Hendra Wijaya",
      message_text: "Jam operasional layanan customer support sampai jam berapa?",
      timestamp: "2026-11-30T12:15:00Z",
    });

    const incidentId = created.body.data.id as string;
    const updated = await request(app)
      .patch(`/api/incidents/${incidentId}/category`)
      .send({ category: "Billing" });

    expect(updated.status).toBe(200);
    expect(updated.body.data.category).toBe("Billing");
    expect(updated.body.data.is_category_overridden).toBe(true);
  });

  it("menangani race condition saat 2 request message_id identik masuk bersamaan tanpa error 500 atau duplikasi eskalasi", async () => {
    const { app, repository, notionSpy, whatsappSpy, aiSpy } = setupTestApp();

    // Tunda analisis AI 30ms agar kedua request paralel sama-sama lolos cek findByMessageId awal
    const realAnalyzer = new AiTriageService({
      provider: "mock",
      apiKey: "",
      model: "mock",
      timeoutMs: 1000,
    });
    aiSpy.mockImplementation(async (text, name, imageUrl) => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return realAnalyzer.analyze(text, name, imageUrl);
    });

    const payload = {
      message_id: "MSG-RACE-CONCURRENT-01",
      sender_phone: "+6281234567890",
      customer_name: "Budi Santoso",
      message_text: "Aplikasi selalu force close saat saya klik tombol bayar!",
      timestamp: "2026-11-30T10:00:00Z",
    };

    const [resA, resB] = await Promise.all([
      request(app).post("/api/webhooks/incoming-message").send(payload),
      request(app).post("/api/webhooks/incoming-message").send(payload),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 201]);
    expect(resA.body.data.id).toBe(resB.body.data.id);

    const allRecords = await repository.findAll();
    expect(allRecords).toHaveLength(1);
    expect(notionSpy).toHaveBeenCalledTimes(1);
    expect(whatsappSpy).toHaveBeenCalledTimes(1);
  });
});
