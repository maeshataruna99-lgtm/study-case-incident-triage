import "dotenv/config";
import { z } from "zod";

/**
 * Skema validasi variabel environment backend.
 * Memastikan nilai konfigurasi aman dan memiliki default lokal yang terukur.
 */
const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  DATABASE_URL: z
    .string()
    .default("postgresql://triage_user:triage_secret@localhost:5432/incident_triage?schema=public"),
  AI_PROVIDER: z.enum(["mock", "openai", "gemini", "openrouter"]).default("mock"),
  AI_API_KEY: z.string().optional().default(""),
  AI_MODEL: z.string().default("gpt-4o-mini"),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  EXTERNAL_RETRY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(5).default(3),
  EXTERNAL_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(5000).default(200),
  NOTION_MOCK_FAIL_RATE: z.coerce.number().min(0).max(1).default(0),
  WHATSAPP_MOCK_FAIL_RATE: z.coerce.number().min(0).max(1).default(0),
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Memuat dan memvalidasi environment aplikasi satu kali saat startup.
 */
export const env: AppEnv = envSchema.parse(process.env);
