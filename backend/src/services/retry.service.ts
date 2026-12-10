import { redactSecrets } from "../utils/security.util";

/**
 * Error khusus kegagalan API eksternal yang membawa kode status HTTP dan flag retryable.
 */
export class ExternalApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ExternalApiError";
  }
}

/**
 * Opsi konfigurasi untuk mekanisme exponential backoff retry.
 */
export interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
}

/**
 * Hasil eksekusi operasi dengan retry yang selalu terstruktur tanpa melempar uncaught error.
 */
export interface RetryOutcome<T> {
  success: boolean;
  data: T | null;
  error: string | null;
  attempts: number;
}

const TRANSIENT_NETWORK_CODES = new Set([
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
]);

/**
 * Mengekstrak kode error jaringan dari `err.code` maupun `err.cause.code` (standar Node.js fetch/undici).
 */
function extractNetworkErrorCode(err: Error): string | null {
  const directCode = (err as NodeJS.ErrnoException).code;
  if (typeof directCode === "string") {
    return directCode;
  }

  const cause = (err as Error & { cause?: unknown }).cause;
  if (cause && typeof cause === "object" && "code" in cause) {
    const causeCode = (cause as { code?: unknown }).code;
    if (typeof causeCode === "string") {
      return causeCode;
    }
  }

  return null;
}

/**
 * Klasifikasi eksplisit apakah suatu error bersifat sementara (transient) dan layak di-retry.
 * Hanya mengizinkan retry untuk HTTP 408/429/5xx atau kegagalan jaringan/timeout (`err.code` & `err.cause.code`);
 * menolak retry untuk error permanen (HTTP 400/401/403/404, validasi, atau bug konfigurasi).
 */
export function isRetryableError(err: unknown): boolean {
  if (err instanceof ExternalApiError) {
    if (!err.retryable) {
      return false;
    }
    return err.statusCode === 429 || err.statusCode === 408 || err.statusCode >= 500;
  }

  if (err instanceof Error) {
    if (err.name === "AbortError" || err.name === "TimeoutError") {
      return true;
    }
    const code = extractNetworkErrorCode(err);
    if (code && TRANSIENT_NETWORK_CODES.has(code)) {
      return true;
    }
    if (/timeout|timed out|socket hang up/i.test(err.message)) {
      return true;
    }
  }

  return false;
}

/**
 * Eksekutor retry berbasis OOP dengan strategi exponential backoff
 * khusus untuk kegagalan transient (HTTP 408, 429, 5xx, atau network timeout).
 */
export class RetryExecutor {
  constructor(private readonly options: RetryOptions) {}

  /**
   * Menjalankan operasi async hingga berhasil, menemui error permanen, atau mencapai `maxAttempts`.
   */
  async execute<T>(operation: (attempt: number) => Promise<T>): Promise<RetryOutcome<T>> {
    let lastError = "Unknown external integration error";

    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt += 1) {
      try {
        const data = await operation(attempt);
        return {
          success: true,
          data,
          error: null,
          attempts: attempt,
        };
      } catch (err) {
        lastError = redactSecrets(err instanceof Error ? err.message : String(err));
        const shouldRetry = isRetryableError(err);

        if (!shouldRetry || attempt >= this.options.maxAttempts) {
          return {
            success: false,
            data: null,
            error: `${lastError} (setelah ${attempt} percobaan)`,
            attempts: attempt,
          };
        }

        const backoffMs = this.options.baseDelayMs * Math.pow(2, attempt - 1);
        await this.delay(backoffMs);
      }
    }

    return {
      success: false,
      data: null,
      error: lastError,
      attempts: this.options.maxAttempts,
    };
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
