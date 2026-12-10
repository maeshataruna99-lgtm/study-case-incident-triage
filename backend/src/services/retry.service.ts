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

/**
 * Eksekutor retry berbasis OOP dengan strategi exponential backoff
 * khusus untuk kegagalan transient (HTTP 429, 5xx, atau timeout).
 */
export class RetryExecutor {
  constructor(private readonly options: RetryOptions) {}

  /**
   * Menjalankan operasi async hingga berhasil atau mencapai batas `maxAttempts`.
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
        lastError = err instanceof Error ? err.message : String(err);
        const isRetryable = err instanceof ExternalApiError ? err.retryable : true;

        if (!isRetryable || attempt >= this.options.maxAttempts) {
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
