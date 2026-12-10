import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { redactSecrets } from "../utils/security.util";

/**
 * Error HTTP terstruktur untuk dilempar dari controller atau service.
 */
export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown,
    public readonly code = "REQUEST_ERROR",
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/**
 * Middleware penanganan error terpusat.
 * Mengubah ZodError, HttpError, dan error tak terduga menjadi respons JSON konsisten
 * sekaligus menyensor kredensial rahasia sebelum dicatat ke log.
 */
export function errorHandlerMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Payload atau parameter permintaan tidak valid.",
      details: err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: redactSecrets(err.message),
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  const safeLog = redactSecrets(err instanceof Error ? err.message : String(err));
  console.error("[error-handler] Unhandled error:", safeLog);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan internal pada server.",
  });
}
