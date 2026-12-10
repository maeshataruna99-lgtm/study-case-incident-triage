import { Router } from "express";
import type { IncidentController } from "../controllers/incident.controller";

/**
 * Mendaftarkan seluruh endpoint REST untuk webhook masuk dan manajemen insiden.
 */
export function createIncidentRouter(controller: IncidentController): Router {
  const router = Router();

  router.post("/webhooks/incoming-message", controller.handleIncomingWebhook);
  router.get("/incidents/metrics", controller.getMetrics);
  router.get("/incidents", controller.listIncidents);
  router.patch("/incidents/:id/category", controller.overrideCategory);
  router.post("/incidents/:id/retry-sync", controller.retrySync);

  return router;
}
