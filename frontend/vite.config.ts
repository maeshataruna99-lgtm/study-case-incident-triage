import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Konfigurasi Vite untuk dashboard operasional React.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
});
