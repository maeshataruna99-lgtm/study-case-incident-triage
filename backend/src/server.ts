import { createApp } from "./app";
import { env } from "./config/env";

/**
 * Entrypoint utama server HTTP backend.
 */
const app = createApp();

app.listen(env.PORT, () => {
  console.info(`[backend] Incident Triage API aktif pada http://localhost:${env.PORT}`);
});
