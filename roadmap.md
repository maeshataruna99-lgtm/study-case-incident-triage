# Roadmap Pengerjaan (`roadmap.md`)

Daftar tugas bertahap untuk **Smart Customer Feedback & Incident Triage System**. Setiap sub-poin dikerjakan berurutan dan dicatat dengan satu commit sesuai aturan `commitlint`.

## Fase 1 — Fondasi, Aturan & Guardrail
- [x] **1.1** Buat dokumentasi aturan arsitektur (`ai_agent.md`), `roadmap.md`, `.gitignore`, dan `.env.example` — `docs: add architecture rules and project roadmap`
- [x] **1.2** Konfigurasi root workspace, `eslint`, `commitlint`, dan hook `husky` — `chore: configure eslint, commitlint, and husky hooks`

## Fase 2 — Backend MVC, Database & Seeder (Bagian A)
- [x] **2.1** Inisialisasi struktur proyek `/backend` (Express + TypeScript + Prisma schema PostgreSQL) — `feat(backend): scaffold express typescript mvc and prisma schema`
- [x] **2.2** Implementasi `Entity`, `DTO` (validasi Zod), dan `IncidentRepository` (idempotent by `message_id`) — `feat(backend): add incident entity, zod dtos, and repository`
- [x] **2.3** Implementasi idempotent data seeder (`prisma/seed.ts`) — `feat(backend): add idempotent database seeder`

## Fase 3 — AI Triage Pipeline & Third-Party Retry Integration (Bagian A)
- [x] **3.1** Implementasi `AiTriageService` (dukungan LLM API + structured fallback & safe JSON parsing) — `feat(backend): implement ai triage pipeline with safe parsing`
- [x] **3.2** Implementasi `RetryExecutor`, `NotionSyncService`, dan `WhatsAppReplyService` (mock + simulasi kegagalan 429/500/timeout) — `feat(backend): add notion and whatsapp integrations with retry backoff`
- [x] **3.3** Implementasi `IncidentService`, `IncidentController`, routes REST API, dan entrypoint server — `feat(backend): wire webhook, metrics, override, and retry endpoints`

## Fase 4 — Operational Monitoring Dashboard (Bagian B)
- [x] **4.1** Inisialisasi `/frontend` (React + Vite + TypeScript) dengan design tokens gaya Stripe Docs — `feat(frontend): scaffold react dashboard with stripe-inspired tokens`
- [x] **4.2** Implementasi tampilan Overview Metrics, distribusi kategori, Incident Feed Table, filter urgensi, manual override kategori, retry sync, dan simulator webhook — `feat(frontend): implement incident triage monitoring dashboard`

## Fase 5 — Automated Testing & Verifikasi Idempotency (Bagian D)
- [x] **5.1** Implementasi automated tests di `/tests` (validasi webhook, idempotency `message_id`, safe parsing AI, dan retry/fallback integrasi eksternal) — `test: add webhook, idempotency, ai parsing, and retry fallback tests`

## Fase 6 — Containerization, Code Review Laravel & Dokumentasi (Bagian C & D)
- [x] **6.1** Tambahkan `Dockerfile` (backend & frontend) dan `docker-compose.yml` — `chore(docker): add multi-service dockerfiles and docker-compose`
- [x] **6.2** Tulis analisis code review & regresi Laravel di `REVIEW_NOTES.md` — `docs: add laravel code review and regression analysis notes`
- [x] **6.3** Tulis dokumentasi lengkap di `README.md` dan `AI_USAGE.md` — `docs: add project readme and ai usage documentation`

## Fase 7 — Turborepo Monorepo, DeepSeek Multimodal & Perapihan Env
- [x] **7.1** Konfigurasi Turborepo monorepo (`npm start dev` / `npm run dev`) & orkestrasi Docker langsung jalan tanpa command tambahan — `chore(monorepo): configure turborepo workspaces and zero-step docker orchestration`
- [x] **7.2** Tambahkan integrasi DeepSeek API (`https://api.deepseek.com`) dengan dukungan multimodal image pada backend & schema — `feat(backend): add deepseek multimodal image support to ai triage`
- [ ] **7.3** Tambahkan dukungan gambar multimodal di dashboard, automated test DeepSeek, perapihan `.env.example`, dan update `README.md` — `feat(frontend): add multimodal image input, deepseek tests, and clean env example`
