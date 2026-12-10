import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { z } from "zod";
import { prisma } from "./config/database";
import { env } from "./config/env";
import { IncidentController } from "./controllers/incident.controller";
import { errorHandlerMiddleware } from "./middlewares/error-handler.middleware";
import {
  createRateLimitMiddleware,
  type RateLimitConfig,
} from "./middlewares/rate-limit.middleware";
import {
  PrismaIncidentRepository,
  type IIncidentRepository,
} from "./repositories/incident.repository";
import { createIncidentRouter } from "./routes/incident.routes";
import {
  AVAILABLE_AI_MODELS,
  AiTriageService,
  type IAiTriageService,
} from "./services/ai-triage.service";
import { IncidentService } from "./services/incident.service";
import {
  NotionSyncService,
  WhatsAppReplyService,
  type INotionSyncService,
  type IWhatsAppReplyService,
} from "./services/integrations.service";
import { RetryExecutor } from "./services/retry.service";

const selectModelSchema = z.object({
  provider: z.enum(["deepseek", "openai", "gemini", "openrouter", "mock"]),
  model: z.string().trim().min(1).max(120),
});

/**
 * Opsi dependency injection untuk factory aplikasi Express agar mudah diuji.
 */
export interface AppDependencies {
  repository?: IIncidentRepository;
  aiTriageService?: IAiTriageService;
  notionService?: INotionSyncService;
  whatsappService?: IWhatsAppReplyService;
  retryExecutor?: RetryExecutor;
  rateLimit?: RateLimitConfig;
  allowRuntimeModelSwitch?: boolean;
  allowFailureSimulation?: boolean;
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
  app.use(express.json({ limit: "6mb" }));

  const repository = deps.repository ?? new PrismaIncidentRepository(prisma);
  const isDeepSeek = env.AI_PROVIDER === "deepseek";
  const defaultAiService = new AiTriageService({
    provider: env.AI_PROVIDER,
    apiKey: isDeepSeek ? env.DEEPSEEK_API_KEY || env.AI_API_KEY : env.AI_API_KEY,
    model: isDeepSeek ? env.DEEPSEEK_MODEL : env.AI_MODEL,
    timeoutMs: env.AI_TIMEOUT_MS,
    deepseekBaseUrl: env.DEEPSEEK_BASE_URL,
    providerKeys: {
      deepseek: env.DEEPSEEK_API_KEY || env.AI_API_KEY,
      openai: env.AI_API_KEY,
      gemini: env.AI_API_KEY,
      openrouter: env.AI_API_KEY,
    },
  });
  const aiTriageService = deps.aiTriageService ?? defaultAiService;
  const notionService = deps.notionService ?? new NotionSyncService(env.NOTION_MOCK_FAIL_RATE);
  const whatsappService =
    deps.whatsappService ?? new WhatsAppReplyService(env.WHATSAPP_MOCK_FAIL_RATE);
  const retryExecutor =
    deps.retryExecutor ??
    new RetryExecutor({
      maxAttempts: env.EXTERNAL_RETRY_MAX_ATTEMPTS,
      baseDelayMs: env.EXTERNAL_RETRY_BASE_DELAY_MS,
    });

  const allowRuntimeModelSwitch = deps.allowRuntimeModelSwitch ?? env.ALLOW_RUNTIME_MODEL_SWITCH;
  const allowFailureSimulation = deps.allowFailureSimulation ?? env.ALLOW_FAILURE_SIMULATION;

  const incidentService = new IncidentService(
    repository,
    aiTriageService,
    notionService,
    whatsappService,
    retryExecutor,
    allowFailureSimulation,
  );
  const incidentController = new IncidentController(incidentService);

  app.get("/health", (_req, res) => {
    const active =
      aiTriageService instanceof AiTriageService
        ? aiTriageService.getActiveConfig()
        : { provider: env.AI_PROVIDER, model: env.DEEPSEEK_MODEL };

    res.status(200).json({
      status: "ok",
      service: "incident-triage-backend",
      ai_provider: active.provider,
      ai_model: active.model,
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/ai/models", (_req, res) => {
    const active =
      aiTriageService instanceof AiTriageService
        ? aiTriageService.getActiveConfig()
        : {
            provider: env.AI_PROVIDER,
            model: env.DEEPSEEK_MODEL,
            hasApiKey: false,
            availableModels: AVAILABLE_AI_MODELS,
          };

    res.status(200).json({ data: active });
  });

  app.patch("/api/ai/model", (req, res, next) => {
    try {
      if (!allowRuntimeModelSwitch) {
        res.status(403).json({
          error: "FEATURE_DISABLED",
          message: "Pengubahan model AI saat runtime dinonaktifkan oleh konfigurasi server.",
        });
        return;
      }

      const { provider, model } = selectModelSchema.parse(req.body);
      const updated =
        aiTriageService instanceof AiTriageService
          ? aiTriageService.setActiveModel(provider, model)
          : { provider, model, hasApiKey: false };

      res.status(200).json({
        message: `Model AI aktif diubah ke ${updated.provider} (${updated.model}).`,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  });

  const rateLimiter = createRateLimitMiddleware(
    deps.rateLimit ?? {
      windowMs: 60_000,
      maxPerIp: 30,
      maxPerPhone: 10,
      enabled: env.NODE_ENV !== "test",
    },
  );

  app.use("/api", createIncidentRouter(incidentController, rateLimiter));
  app.use(errorHandlerMiddleware);

  return app;
}
