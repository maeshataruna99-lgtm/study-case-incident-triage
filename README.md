# 🚨 Smart Customer Feedback & Incident Triage System

Sistem sederhana untuk menerima pesan keluhan pelanggan, mengelompokkannya otomatis menggunakan AI, menindaklanjuti kasus darurat ke Notion & WhatsApp, serta memantaunya lewat dashboard operasional.

---

## 🧭 Navigasi Cepat (Jump Links)

| Bagian | Isi Ringkas | Link Langsung |
|---|---|---|
| **Tujuan & Workflow** | Alasan proyek dibuat & alur kerja singkat | [Lihat Penjelasan](#tujuan-workflow) |
| **Kelengkapan File Wajib** | Checklist file syarat pengumpulan study case | [Lihat Checklist](#kelengkapan-file-wajib) |
| **Ringkasan Deliverable** | Pemetaan spesifikasi Bagian A–D ke kode | [Lihat Deliverable](#ringkasan-deliverable) |
| **Cara Menjalankan** | Setup Docker Compose & lokal (Turborepo) | [Lihat Panduan](#panduan-instalasi) |
| **API & Contoh Uji** | Daftar endpoint & contoh `curl` | [Lihat API](#daftar-endpoint) |
| **Automated Tests** | Cara menjalankan test, lint, dan build | [Lihat Pengujian](#pengujian-linting-build) |
| **File Requirement** | Dokumen & konfigurasi wajib proyek | [`REVIEW_NOTES.md`](./REVIEW_NOTES.md) · [`AI_USAGE.md`](./AI_USAGE.md) · [`docker-compose.yml`](./docker-compose.yml) · [`.env.example`](./.env.example) |

---

<a id="tujuan-workflow"></a>
## 🎯 Tujuan & Alur Kerja Singkat

Proyek ini dibuat untuk **menghemat waktu tim operasional** dalam menangani pesan keluhan pelanggan yang masuk setiap hari. Tanpa sistem ini, tim harus membaca semua pesan satu per satu untuk membedakan mana pertanyaan biasa dan mana gangguan serius yang harus segera ditangani.

Alur kerjanya berjalan dalam 4 langkah sederhana:

1. **Terima & Simpan Pesan** — Keluhan masuk lewat webhook (`POST /api/webhooks/incoming-message`). Sistem mengecek `message_id` agar pesan yang sama tidak diproses dua kali, lalu menyimpannya ke PostgreSQL.
2. **Klasifikasi Otomatis oleh AI** — AI membaca teks (dan gambar lampiran jika ada), lalu menghasilkan 4 hal: **Kategori**, **Sentimen**, **Tingkat Urgensi**, dan **Ringkasan** maksimal 2 kalimat. Jika API key tidak diisi atau AI sedang error, sistem memakai aturan cadangan lokal agar tetap berjalan.
3. **Eskalasi Kasus Darurat** — Jika urgensi bernilai `High` atau `Critical`, sistem otomatis mencatat tiket ke Notion dan mengirim balasan WhatsApp ke pelanggan. Jika koneksi gagal atau timeout, sistem mencoba ulang otomatis.
4. **Pantau & Kelola di Dashboard** — Semua insiden tampil di dashboard React. Tim bisa memantau angka ringkasan, mencari data, mengubah kategori secara manual, atau menekan tombol retry jika ada pengiriman yang gagal.

---

<a id="kelengkapan-file-wajib"></a>
## ✅ Konfirmasi Kelengkapan File Wajib

| Syarat File | Keterangan | Lokasi File | Status |
|---|---|---|---|
| `README.md` & `.env.example` | Panduan menjalankan aplikasi & templat environment variables | [`README.md`](./README.md) · [`.env.example`](./.env.example) | Tersedia |
| `docker-compose.yml` & `Dockerfile` | Konfigurasi container Database, Backend, dan Frontend | [`docker-compose.yml`](./docker-compose.yml) · [`backend/Dockerfile`](./backend/Dockerfile) · [`frontend/Dockerfile`](./frontend/Dockerfile) | Tersedia |
| `REVIEW_NOTES.md` | Analisis code review & dampak pre-release Bagian C (Laravel) | [`REVIEW_NOTES.md`](./REVIEW_NOTES.md) | Tersedia |
| `AI_USAGE.md` | Log penggunaan AI assistant, prompt kunci, & perbaikan manual | [`AI_USAGE.md`](./AI_USAGE.md) | Tersedia |
| Unit / Integration Test | 4 test suite (18 test cases) dengan Jest & Supertest | [`tests/`](./tests) | Tersedia |

---

<a id="ringkasan-deliverable"></a>
## 📋 Ringkasan Deliverable & Bukti Kesesuaian Study Case

| Bagian Study Case | Syarat Spesifikasi | Bukti Implementasi di Repository |
|---|---|---|
| **Bagian A.1 — Webhook Receiver** | `POST /api/webhooks/incoming-message`, validasi payload minimal, simpan data mentah ke PostgreSQL/MySQL | [`backend/src/routes/incident.routes.ts`](./backend/src/routes/incident.routes.ts), [`backend/src/dtos/incident.dto.ts`](./backend/src/dtos/incident.dto.ts), [`backend/prisma/schema.prisma`](./backend/prisma/schema.prisma) (`raw_payload` JSON + `UNIQUE message_id`) |
| **Bagian A.2 — AI Triage & NLP Pipeline** | LLM API / structured mock → JSON (`Category`, `Sentiment`, `Urgency`, `Summary` max 2 kalimat) + safe parsing | [`backend/src/services/ai-triage.service.ts`](./backend/src/services/ai-triage.service.ts) (mendukung DeepSeek Multimodal, OpenAI, Gemini, OpenRouter, & structured mock fallback) |
| **Bagian A.3 — Third-Party Integration** | Urgensi `High`/`Critical` memicu Notion Sync & WhatsApp Auto-Reply dengan retry/error handling (`429`/`500`/timeout) | [`backend/src/services/retry.service.ts`](./backend/src/services/retry.service.ts), [`backend/src/services/integrations.service.ts`](./backend/src/services/integrations.service.ts), [`backend/src/services/incident.service.ts`](./backend/src/services/incident.service.ts) |
| **Bagian B — Operational Dashboard** | React JS: Metrics Overview, Incident Feed Table (badge kategori, urgensi, status sync, filter urgensi), Manual Override & Retry | [`frontend/src/App.tsx`](./frontend/src/App.tsx), [`frontend/src/components/MetricsOverview.tsx`](./frontend/src/components/MetricsOverview.tsx), [`frontend/src/components/IncidentTable.tsx`](./frontend/src/components/IncidentTable.tsx), [`frontend/src/components/WebhookSimulatorModal.tsx`](./frontend/src/components/WebhookSimulatorModal.tsx) |
| **Bagian C — Laravel Code Review** | Analisis risiko production, regresi WhatsApp, dan checklist pre-release (`OrderStatusController::updateStatus`) | [`REVIEW_NOTES.md`](./REVIEW_NOTES.md) |
| **Bagian D — QE, Docker & AI Transparency** | Min. 3 automated test di `/tests`, `Dockerfile` + `docker-compose.yml`, `.env.example`, `AI_USAGE.md` | [`tests/`](./tests), [`docker-compose.yml`](./docker-compose.yml), [`backend/Dockerfile`](./backend/Dockerfile), [`frontend/Dockerfile`](./frontend/Dockerfile), [`.env.example`](./.env.example), [`AI_USAGE.md`](./AI_USAGE.md) |

---

## 🛠️ Tech Stack Detail

| Lapisan | Teknologi | Alasan & Kesesuaian Study Case |
|---|---|---|
| **Monorepo & Orchestration** | **Turborepo 2.x** + npm workspaces | Menjalankan `/backend` dan `/frontend` serentak lewat satu perintah (`npm start dev` / `npm run dev`) dan build paralel. |
| **Backend API (Bagian A)** | **Node.js 22**, **Express 5**, **TypeScript 5.8** | Sesuai spesifikasi (*Node.js Express/NestJS*), struktur MVC ketat (`Controller → Service → Repository/Entity`), ringan, dan zero-boilerplate. |
| **Validasi & Kontrak DTO** | **Zod 3.x** | Validasi ketat payload webhook, query filter, parameter override, dan *safe schema parsing* respons AI Triage. |
| **Database & ORM (Bagian A)** | **PostgreSQL 16** + **Prisma ORM 6.x** | Sesuai spesifikasi (*PostgreSQL/MySQL*), menyimpan `raw_payload` (JSONB), constraint `UNIQUE` pada `message_id` (idempotency), dan seeder idempotent (`upsert`). |
| **AI & Multimodal Pipeline** | **DeepSeek API** (`deepseek-flash` multimodal), **OpenAI**, **Gemini**, **OpenRouter**, + **Structured Mock** | Mendukung teks dan lampiran gambar (`image_url` / base64 data URI) dengan *safe JSON parser* dan fallback deterministik jika API key kosong atau respons LLM rusak. |
| **Frontend Dashboard (Bagian B)** | **React 19**, **Vite 6**, **TypeScript**, **Lucide React** | Sesuai spesifikasi (*React JS ES6+*), desain minimalis kontras tinggi bergaya dokumentasi Stripe, responsif, tanpa dependensi berat. |
| **Automated Testing (Bagian D)** | **Jest 29**, **ts-jest**, **Supertest 7** | Menguji validasi payload, idempotency `message_id`, parsing output AI (termasuk multimodal DeepSeek), dan retry/fallback HTTP `429`/`500`/timeout. |
| **Quality & Git Guardrails** | **ESLint 9 (Flat Config)**, **Commitlint**, **Husky** | Menjamin konsistensi kode lintas workspace serta riwayat commit mengikuti Conventional Commits sesuai [`roadmap.md`](./roadmap.md). |
| **Containerization (Bagian D)** | **Docker** (multi-stage build) + **Docker Compose** + **Nginx 1.27** | Orkestrasi otomatis PostgreSQL → Backend (auto `prisma db push` + seed idempotent) → Frontend dalam satu perintah. |

---

## 🏗️ Arsitektur Sistem

```text
Webhook (WhatsApp / Client / Simulator UI)
   │  POST /api/webhooks/incoming-message (teks + opsional image_url/base64)
   ▼
[IncidentController] ─── Validasi DTO (Zod)
   │
   ▼
[IncidentService] ────── Cek Idempotency (`message_id` UNIQUE di DB)
   ├──▶ [AiTriageService] (DeepSeek Multimodal / OpenAI / Gemini / OpenRouter / Mock)
   │       └─ Safe JSON Parser + batas ringkasan maksimal 2 kalimat
   ├──▶ [IncidentRepository] (Prisma PostgreSQL / InMemory untuk testing)
   └──▶ Jika Urgency = High atau Critical:
          ├──▶ [RetryExecutor (Exponential Backoff)] ──▶ [NotionSyncService]
          └──▶ [RetryExecutor (Exponential Backoff)] ──▶ [WhatsAppReplyService]
```

---

## 📂 Struktur Repository

```text
/
├── backend/                     # REST API Express + TypeScript + Prisma (MVC + DTO + Entity)
│   ├── prisma/                  # schema.prisma & idempotent seed.ts
│   ├── src/                     # config, controllers, dtos, entities, middlewares, repositories, routes, services
│   └── Dockerfile               # Multi-stage build + auto prisma db push & seed saat start
├── frontend/                    # Operational Monitoring Dashboard (React + Vite + TypeScript)
│   ├── src/                     # api, components, styles, types
│   ├── nginx.conf               # Konfigurasi SPA Nginx
│   └── Dockerfile               # Multi-stage build React -> Nginx
├── tests/                       # 4 Automated Test Suites (18 Test Cases)
│   ├── webhook-validation.test.ts
│   ├── ai-triage-parser.test.ts
│   ├── external-retry-fallback.test.ts
│   └── security-hardening.test.ts
├── scripts/run-turbo.mjs        # Wrapper agar `npm start dev` menjalankan seluruh workspace
├── docker-compose.yml           # Orkestrasi PostgreSQL + Backend + Frontend siap pakai
├── turbo.json                   # Pipeline Turborepo (dev, build, test)
├── .env.example                 # Templat variabel environment rapi per kategori
├── REVIEW_NOTES.md              # Hasil code review & analisis regresi Laravel (Bagian C)
├── AI_USAGE.md                  # Transparansi penggunaan AI Coding Assistant (Bagian D)
├── ai_agent.md                  # Kontrak arsitektur & standar engineering repository
└── roadmap.md                   # Checklist pengerjaan bertahap per commit
```

---

<a id="panduan-instalasi"></a>
## 🚀 Panduan Instalasi Step-by-Step

### Opsi 1 — Menjalankan via Docker Compose (Direkomendasikan, 1 Perintah Langsung Jalan)

Tidak perlu menyalin `.env` atau menjalankan migrasi/seeding secara manual—seluruh nilai default dan otomatisasi sudah terpasang di `docker-compose.yml` dan `backend/Dockerfile`.

1. **Clone repository dan masuk ke direktori proyek:**
   ```bash
   git clone https://github.com/maeshataruna99-lgtm/study-case-incident-triage.git
   cd study-case-incident-triage
   ```
2. **Build dan jalankan seluruh service (PostgreSQL, Backend + auto-seed, Frontend):**
   ```bash
   docker compose up --build
   ```
3. **Buka aplikasi setelah seluruh container berstatus healthy:**
   - 🖥️ **Operational Dashboard (React):** `http://localhost:5173`
   - ⚙️ **Backend Health Check:** `http://localhost:4000/health`
   - 🗄️ **PostgreSQL:** `localhost:5432` (`triage_user` / `incident_triage`)
4. *(Opsional)* **Aktifkan DeepSeek Multimodal API asli:**
   Salin `.env.example` ke `.env`, ubah `AI_PROVIDER=deepseek` dan isi `DEEPSEEK_API_KEY`, lalu jalankan ulang `docker compose up --build`.
5. **Menghentikan seluruh container:**
   ```bash
   docker compose down
   ```

---

### Opsi 2 — Menjalankan Secara Lokal (Turborepo Monorepo)

**Prasyarat:** Node.js `>= 20`, npm `>= 10`, dan PostgreSQL aktif.

1. **Salin konfigurasi environment:**
   ```bash
   cp .env.example .env
   ```
   *(Sesuaikan `DATABASE_URL` di `.env` dengan kredensial PostgreSQL lokal Anda.)*
2. **Install seluruh dependency workspace (root, backend, dan frontend):**
   ```bash
   npm install
   ```
3. **Generate Prisma Client, push skema tabel, dan jalankan seeder idempotent:**
   ```bash
   npm --prefix backend run prisma:generate
   npm --prefix backend run prisma:push
   npm --prefix backend run prisma:seed
   ```
4. **Jalankan Backend (port `4000`) & Frontend (port `5173`) bersamaan lewat Turborepo:**
   ```bash
   npm start dev
   # Alternatif yang setara: npm start  atau  npm run dev
   ```

---

<a id="daftar-endpoint"></a>
## 🔌 Daftar Endpoint REST API

| Method | Endpoint | Deskripsi |
|---|---|---|
| `GET` | `/health` | Status kesehatan server dan provider AI yang aktif |
| `POST` | `/api/webhooks/incoming-message` | Menerima payload webhook (teks + opsional `image_url`), validasi DTO, AI Triage, simpan DB, dan eskalasi otomatis |
| `GET` | `/api/incidents` | Daftar insiden terurut terbaru (mendukung `?urgency=`, `?category=`, `?search=`) |
| `GET` | `/api/incidents/metrics` | Ringkasan total pesan masuk, distribusi kategori/urgensi, jumlah `High`/`Critical`, dan jumlah sync gagal |
| `PATCH` | `/api/incidents/:id/category` | Manual override kategori insiden oleh tim operasional |
| `POST` | `/api/incidents/:id/retry-sync` | Memicu ulang sinkronisasi Notion dan/atau WhatsApp (`target: "notion" \| "whatsapp" \| "all"`) secara idempotent |

### 🧪 Contoh Uji Cepat via `curl`

**1. Kirim webhook dengan lampiran gambar multimodal:**
```bash
curl -X POST http://localhost:4000/api/webhooks/incoming-message \
  -H "Content-Type: application/json" \
  -d '{
    "message_id": "MSG-2026-101",
    "sender_phone": "+6281234567890",
    "customer_name": "Budi Santoso",
    "message_text": "Aplikasi selalu force close saat saya klik tombol bayar!",
    "image_url": "https://example.com/checkout-crash.png",
    "timestamp": "2026-11-30T10:00:00Z"
  }'
```

**2. Uji Idempotency (kirim ulang `message_id` yang sama → respons HTTP `200`, `idempotent: true`, tanpa duplikat):**
Jalankan kembali perintah `curl` di atas dengan `message_id: "MSG-2026-101"`.

**3. Simulasi kegagalan integrasi eksternal (`HTTP 429` / `500` / `timeout`) untuk menguji retry:**
```bash
curl -X POST http://localhost:4000/api/webhooks/incoming-message \
  -H "Content-Type: application/json" \
  -d '{
    "message_id": "MSG-2026-102",
    "sender_phone": "+6281198765432",
    "customer_name": "Siti Rahmawati",
    "message_text": "Saldo saya terpotong dua kali untuk invoice #INV-9921!",
    "timestamp": "2026-11-30T10:20:00Z",
    "simulate_failure": { "notion": "429", "whatsapp": "timeout" }
  }'
```

---

<a id="pengujian-linting-build"></a>
## ✅ Pengujian, Linting & Build

```bash
# 1. Jalankan seluruh automated tests (4 suite, 18 test cases)
npm test

# 2. Jalankan ESLint lintas /backend, /frontend, dan /tests
npm run lint

# 3. Jalankan production build seluruh workspace via Turborepo
npm run build
```

---

## 📚 Dokumen Terkait

- 📝 [**`REVIEW_NOTES.md`**](./REVIEW_NOTES.md) — Hasil *code review* dan analisis regresi Laravel (`OrderStatusController::updateStatus`).
- 🤖 [**`AI_USAGE.md`**](./AI_USAGE.md) — Dokumentasi transparansi penggunaan AI Coding Assistant & perbaikan manual.
- 📐 [**`ai_agent.md`**](./ai_agent.md) — Kontrak arsitektur MVC, DTO, Entity, idempotency, dan standar kode.
- 🗺️ [**`roadmap.md`**](./roadmap.md) — Daftar progres pengerjaan bertahap per commit.
