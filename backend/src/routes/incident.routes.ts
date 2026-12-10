import { Router, type RequestHandler } from "express";
import type { IncidentController } from "../controllers/incident.controller";

/**
 * Mendaftarkan seluruh endpoint REST untuk webhook masuk dan manajemen insiden.
 * Endpoint yang memicu AI atau integrasi eksternal dilindungi oleh rate limiter.
 */
export function createIncidentRouter(
  controller: IncidentController,
  rateLimiter?: RequestHandler,
): Router {
  const router = Router();
  const limitMiddleware: RequestHandler = rateLimiter ?? ((_req, _res, next) => next());

  router.post("/webhooks/incoming-message", limitMiddleware, controller.handleIncomingWebhook);
  router.get("/incidents/metrics", controller.getMetrics);
  router.get("/incidents", controller.listIncidents);
  router.patch("/incidents/:id/category", controller.overrideCategory);
  router.post("/incidents/:id/retry-sync", limitMiddleware, controller.retrySync);

  return router;
}
