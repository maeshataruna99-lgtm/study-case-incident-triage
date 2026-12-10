import "dotenv/config";
import { z } from "zod";

const envBoolean = (defaultValue: boolean) =>
  z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === "") return defaultValue;
      if (typeof val === "boolean") return val;
      const normalized = val.trim().toLowerCase();
      if (["true", "1", "yes", "on"].includes(normalized)) return true;
      if (["false", "0", "no", "off"].includes(normalized)) return false;
      return defaultValue;
    });

/**
 * Skema validasi variabel environment backend.
 * Mendukung provider AI: mock, deepseek (multimodal), openai, gemini, dan openrouter.
 */
const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  DATABASE_URL: z
    .string()
    .default("postgresql://triage_user:triage_secret@localhost:5432/incident_triage?schema=public"),
  AI_PROVIDER: z.enum(["mock", "deepseek", "openai", "gemini", "openrouter"]).default("deepseek"),
  AI_API_KEY: z.string().optional().default(""),
  AI_MODEL: z.string().default("deepseek-flash"),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(12000),
  DEEPSEEK_API_KEY: z.string().optional().default(""),
  DEEPSEEK_BASE_URL: z.string().url().default("https://api.deepseek.com"),
  DEEPSEEK_MODEL: z.string().default("deepseek-flash"),
  EXTERNAL_RETRY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(5).default(3),
  EXTERNAL_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(5000).default(200),
  NOTION_MOCK_FAIL_RATE: z.coerce.number().min(0).max(1).default(0),
  WHATSAPP_MOCK_FAIL_RATE: z.coerce.number().min(0).max(1).default(0),
  ALLOW_RUNTIME_MODEL_SWITCH: envBoolean(true),
  ALLOW_FAILURE_SIMULATION: envBoolean(true),
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Memuat dan memvalidasi environment aplikasi satu kali saat startup.
 */
export const env: AppEnv = envSchema.parse(process.env);
