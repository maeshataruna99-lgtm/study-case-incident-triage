import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { prisma } from "./config/database";
import { env } from "./config/env";
import { IncidentController } from "./controllers/incident.controller";
import { errorHandlerMiddleware } from "./middlewares/error-handler.middleware";
import {
  PrismaIncidentRepository,
  type IIncidentRepository,
} from "./repositories/incident.repository";
import { createIncidentRouter } from "./routes/incident.routes";
import { AiTriageService, type IAiTriageService } from "./services/ai-triage.service";
import { IncidentService } from "./services/incident.service";
import {
  NotionSyncService,
  WhatsAppReplyService,
  type INotionSyncService,
  type IWhatsAppReplyService,
} from "./services/integrations.service";
import { RetryExecutor } from "./services/retry.service";

/**
 * Opsi dependency injection untuk factory aplikasi Express agar mudah diuji.
 */
export interface AppDependencies {
  repository?: IIncidentRepository;
  aiTriageService?: IAiTriageService;
  notionService?: INotionSyncService;
  whatsappService?: IWhatsAppReplyService;
  retryExecutor?: RetryExecutor;
}

/**
 * Factory pembuat instance Express dengan seluruh middleware, route, dan dependency MVC.
 */
export function createApp(deps: AppDependencies = {}): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  const repository = deps.repository ?? new PrismaIncidentRepository(prisma);
  const isDeepSeek = env.AI_PROVIDER === "deepseek";
  const aiTriageService =
    deps.aiTriageService ??
    new AiTriageService({
      provider: env.AI_PROVIDER,
      apiKey: isDeepSeek ? env.DEEPSEEK_API_KEY || env.AI_API_KEY : env.AI_API_KEY,
      model: isDeepSeek ? env.DEEPSEEK_MODEL : env.AI_MODEL,
      timeoutMs: env.AI_TIMEOUT_MS,
      deepseekBaseUrl: env.DEEPSEEK_BASE_URL,
    });
  const notionService = deps.notionService ?? new NotionSyncService(env.NOTION_MOCK_FAIL_RATE);
  const whatsappService =
    deps.whatsappService ?? new WhatsAppReplyService(env.WHATSAPP_MOCK_FAIL_RATE);
  const retryExecutor =
    deps.retryExecutor ??
    new RetryExecutor({
      maxAttempts: env.EXTERNAL_RETRY_MAX_ATTEMPTS,
      baseDelayMs: env.EXTERNAL_RETRY_BASE_DELAY_MS,
    });

  const incidentService = new IncidentService(
    repository,
    aiTriageService,
    notionService,
    whatsappService,
    retryExecutor,
  );
  const incidentController = new IncidentController(incidentService);

  app.get("/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      service: "incident-triage-backend",
      ai_provider: env.AI_PROVIDER,
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api", createIncidentRouter(incidentController));
  app.use(errorHandlerMiddleware);

  return app;
}
