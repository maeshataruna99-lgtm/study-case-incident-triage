import type { NextFunction, Request, Response } from "express";

/**
 * Konfigurasi sliding-window rate limiter in-memory untuk mencegah spam & abuse kuota AI.
 */
export interface RateLimitConfig {
  windowMs: number;
  maxPerIp: number;
  maxPerPhone: number;
  enabled?: boolean;
}

/**
 * Middleware rate limiter berbasis sliding-window (tanpa dependency eksternal)
 * yang membatasi jumlah permintaan per IP dan per `sender_phone` pada endpoint webhook/retry.
 */
export function createRateLimitMiddleware(config: RateLimitConfig) {
  const ipHits = new Map<string, number[]>();
  const phoneHits = new Map<string, number[]>();

  function recordAndCheck(
    bucket: Map<string, number[]>,
    key: string,
    limit: number,
    now: number,
  ): { allowed: boolean; retryAfterSec: number } {
    const windowStart = now - config.windowMs;
    const recent = (bucket.get(key) ?? []).filter((ts) => ts > windowStart);

    if (recent.length >= limit) {
      const oldestInWindow = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + config.windowMs - now) / 1000));
      bucket.set(key, recent);
      return { allowed: false, retryAfterSec };
    }

    recent.push(now);
    bucket.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    if (config.enabled === false) {
      next();
      return;
    }

    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    const ipCheck = recordAndCheck(ipHits, clientIp, config.maxPerIp, now);

    if (!ipCheck.allowed) {
      res.setHeader("Retry-After", String(ipCheck.retryAfterSec));
      res.status(429).json({
        error: "RATE_LIMIT_EXCEEDED",
        message: "Terlalu banyak permintaan dari IP ini. Coba lagi beberapa saat.",
        retry_after_seconds: ipCheck.retryAfterSec,
      });
      return;
    }

    const rawPhone =
      req.body && typeof req.body === "object" && "sender_phone" in req.body
        ? (req.body as { sender_phone?: unknown }).sender_phone
        : undefined;

    if (typeof rawPhone === "string" && rawPhone.trim().length > 0) {
      const phoneCheck = recordAndCheck(phoneHits, rawPhone.trim(), config.maxPerPhone, now);
      if (!phoneCheck.allowed) {
        res.setHeader("Retry-After", String(phoneCheck.retryAfterSec));
        res.status(429).json({
          error: "RATE_LIMIT_EXCEEDED",
          message: "Batas pengiriman pesan untuk nomor ini tercapai. Coba lagi beberapa saat.",
          retry_after_seconds: phoneCheck.retryAfterSec,
        });
        return;
      }
    }

    next();
  };
}
