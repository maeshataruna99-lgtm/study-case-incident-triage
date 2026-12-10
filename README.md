# Smart Customer Feedback & Incident Triage System

Sistem otomatisasi penanganan keluhan dan masukan pelanggan berbasis REST API (Express + TypeScript + Prisma + PostgreSQL), pipeline klasifikasi AI Triage, integrasi eskalasi Notion & WhatsApp dengan *exponential backoff retry*, serta Operational Monitoring Dashboard (React + Vite + TypeScript).

## Arsitektur Singkat

```text
Webhook (WhatsApp/Client)
   │  POST /api/webhooks/incoming-message
   ▼
[IncidentController] ── validasi DTO (Zod)
   │
   ▼
[IncidentService] ───── cek idempotency (`message_id` UNIQUE)
   ├──▶ [AiTriageService] (OpenAI / Gemini / OpenRouter / Structured Mock + Safe JSON Parser)
   ├──▶ [IncidentRepository] (Prisma PostgreSQL / InMemory untuk testing)
   └──▶ Jika Urgency High/Critical:
          ├──▶ [RetryExecutor] ──▶ [NotionSyncService] (Mock / 429 / 500 / Timeout)
          └──▶ [RetryExecutor] ──▶ [WhatsAppReplyService] (Mock / 429 / 500 / Timeout)
```

- **Struktur MVC Ketat:** `Controller` (HTTP & DTO) -> `Service` (OOP & orkestrasi) -> `Repository` & `Entity` (akses data & domain).
- **Idempotency:** Pengiriman ulang webhook dengan `message_id` yang sama mengembalikan HTTP `200` (`idempotent: true`) tanpa duplikasi data maupun eskalasi ulang. Aksi *retry sync* juga melewati integrasi yang sudah berstatus `SUCCESS`.
- **Standar Engineering:** Lihat [ai_agent.md](./ai_agent.md) dan tahapan pengerjaan di [roadmap.md](./roadmap.md).

## Struktur Repository

- `/backend` — REST API Express TypeScript, Prisma schema PostgreSQL, dan idempotent seeder.
- `/frontend` — Dashboard operasional React JS (gaya minimalis terinspirasi Stripe Docs).
- `/tests` — Automated test cases (Jest + Supertest).
- `docker-compose.yml` & `.env.example` — Konfigurasi container dan environment.
- `REVIEW_NOTES.md` — Hasil tinjauan kode & analisis regresi Laravel (Bagian C).
- `AI_USAGE.md` — Dokumentasi transparansi alur kerja (Bagian D).

## Menjalankan dengan Docker Compose (Langsung Jalan, Tanpa Perintah Tambahan)

Seluruh variabel environment memiliki nilai default siap pakai di `docker-compose.yml`. Container backend otomatis menjalankan `prisma db push`, seeding data idempotent, dan menyalakan API sebelum frontend aktif:

```bash
docker compose up --build
```

- **Dashboard React:** `http://localhost:5173`
- **Backend API & Health Check:** `http://localhost:4000/health`

*(Opsional)* Jika ingin memakai API key DeepSeek asli (mendukung analisis gambar multimodal), salin `.env.example` ke `.env`, isi `AI_PROVIDER=deepseek` dan `DEEPSEEK_API_KEY=...`, lalu jalankan ulang `docker compose up --build`.

## Menjalankan Secara Lokal (Turborepo Monorepo)

Pastikan Node.js >= 20 dan PostgreSQL aktif, lalu jalankan seluruh workspace (backend + frontend sekaligus) dari root:

```bash
# 1. Install seluruh dependency monorepo
npm install

# 2. Sinkronisasi skema database & jalankan seeder idempotent
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:push
npm --prefix backend run prisma:seed

# 3. Jalankan backend (port 4000) & frontend (port 5173) bersamaan via Turborepo
npm start dev
# atau: npm run dev
```

## Daftar Endpoint REST API

| Method | Endpoint | Kegunaan |
|---|---|---|
| `GET` | `/health` | Pemeriksaan status layanan & provider AI aktif |
| `POST` | `/api/webhooks/incoming-message` | Menerima pesan masuk, validasi DTO, AI Triage, dan eskalasi otomatis |
| `GET` | `/api/incidents` | Daftar insiden dengan filter `?urgency=`, `?category=`, `?search=` |
| `GET` | `/api/incidents/metrics` | Ringkasan total pesan, distribusi kategori, dan jumlah `High`/`Critical` |
| `PATCH` | `/api/incidents/:id/category` | Manual override kategori insiden oleh tim operasional |
| `POST` | `/api/incidents/:id/retry-sync` | Re-trigger sinkronisasi Notion/WhatsApp yang gagal |

### Contoh Uji Webhook dengan Lampiran Gambar Multimodal (`curl`)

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

## Pengujian & Pemeriksaan Kualitas

```bash
# Jalankan seluruh automated test (/tests)
npm test

# Jalankan ESLint lintas backend, frontend, dan tests
npm run lint

# Build produksi backend & frontend
npm run build
```
