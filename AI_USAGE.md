# Transparansi Penggunaan AI (`AI_USAGE.md`)

Dokumen ini mencatat penggunaan AI Coding Assistant selama pengerjaan study case sesuai ketentuan Bagian D, dengan prinsip atribusi minimal dan kontrol penuh arsitektur mengacu pada kontrak di `ai_agent.md`.

## 1. AI Coding Assistant yang Digunakan
- **Google Antigravity IDE** (terintegrasi dengan aturan proyek `ai_agent.md`, `roadmap.md`, ESLint, dan Commitlint).

## 2. Contoh Prompt Utama
1. **Perencanaan & Guardrail:**
   > Susun aturan arsitektur (`ai_agent.md`) berbasis MVC ketat dengan DTO (Zod), Entity, OOP, idempotency webhook (`message_id`), standar seeding idempotent, dokumentasi Bahasa Indonesia, `roadmap.md` bertahap per sub-poin, serta guardrail `eslint` dan `commitlint`.
2. **Backend & Ketahanan Integrasi:**
   > Implementasikan layanan Express + TypeScript + Prisma (PostgreSQL) untuk webhook triage, parser JSON AI aman dengan fallback, serta integrasi Notion dan WhatsApp dengan *exponential backoff retry* dan simulasi kegagalan HTTP 429/500/timeout.
3. **Dashboard Operasional:**
   > Bangun antarmuka React TypeScript minimalis bergaya referensi dokumentasi Stripe (latar putih, hairline border, aksen indigo tunggal) untuk metrik overview, tabel incident feed, filter urgensi, manual override kategori, retry sinkronisasi, dan simulator webhook.
4. **Code Review Laravel & Pengujian:**
   > Analisis risiko *production* dan regresi notifikasi WhatsApp pada `OrderStatusController::updateStatus` ke dalam `REVIEW_NOTES.md`, serta buat automated tests di `/tests` untuk validasi payload, idempotency, safe AI parsing, dan retry fallback.

## 3. Bagian yang Dihasilkan & Verifikasi / Perbaikan Manual
- **Dihasilkan dengan bantuan AI:** Scaffolding struktur MVC backend, skema Prisma & seeder idempotent, komponen React dashboard, konfigurasi Docker, serta skrip test Jest + Supertest.
- **Temuan & perbaikan selama verifikasi:**
  1. **Resolusi Modul `ts-jest` lintas folder (`/tests` & `/backend`):** Konfigurasi awal Jest gagal menemukan tipe `@types/jest` dan `supertest` karena `rootDir` mengarah ke root repo sementara `node_modules` berada di `/backend`. Diperbaiki dengan memetakan `paths` dan `typeRoots` absolut berbasis `path.resolve(__dirname, ...)` pada `backend/jest.config.cjs`.
  2. **Tipe `ImportMeta.env` pada Vite TypeScript:** Build awal frontend gagal pada `import.meta.env.VITE_API_BASE_URL` karena file deklarasi tipe Vite belum ada. Diperbaiki dengan menambahkan `frontend/src/vite-env.d.ts`.
  3. **Idempotency pada Manual Retry:** Memastikan aksi `POST /api/incidents/:id/retry-sync` hanya mengeksekusi ulang target yang belum `SUCCESS` agar integrasi yang sudah berhasil tidak terpicu dua kali.
  4. **Validasi Kontrak & Guardrail:** Seluruh kode diverifikasi secara independen melalui `npm test`, `npm run lint`, `npm run build`, `docker compose config`, dan hook `commitlint` di setiap commit.
