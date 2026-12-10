# Panduan Arsitektur & Standar Engineering (`ai_agent.md`)

Dokumen ini menjadi kontrak kerja tunggal untuk seluruh pengembangan repository **Smart Customer Feedback & Incident Triage System**. Setiap kode, konfigurasi, pengujian, dan commit wajib mematuhi aturan berikut.

## 1. Stack & Struktur Repository

Seluruh layanan menggunakan **TypeScript** agar aturan linting (`eslint`) dan tipe data seragam lintas lapisan:

```text
/
├── backend/                  # REST API Express + TypeScript + Prisma (PostgreSQL)
│   ├── prisma/               # Skema database & idempotent seeder
│   └── src/
│       ├── config/           # Validasi & pemuatan environment
│       ├── controllers/      # Lapisan HTTP (terima request, validasi DTO, kembalikan response)
│       ├── dtos/             # Kontrak input/output & skema validasi Zod
│       ├── entities/         # Representasi model domain & tipe status
│       ├── middlewares/      # Error handler terpusat & request logger
│       ├── repositories/     # Akses data terisolasi (Prisma/in-memory)
│       ├── routes/           # Pemetaan endpoint REST
│       └── services/         # Logika bisnis OOP (Triage, AI, Notion, WhatsApp, Retry)
├── frontend/                 # Operational Monitoring Dashboard (React + Vite + TypeScript)
│   └── src/
│       ├── api/              # Klien HTTP terpusat ke backend
│       ├── components/       # Komponen UI modular (gaya minimalis Stripe Docs)
│       └── types/            # Kontrak tipe data shared dengan backend DTO
├── tests/                    # Automated tests (Jest + Supertest)
├── docker-compose.yml        # Orkestrasi PostgreSQL, Backend, dan Frontend
├── .env.example              # Templat variabel environment
├── roadmap.md                # Daftar tahapan pengerjaan & pemetaan commit
├── REVIEW_NOTES.md           # Hasil tinjauan kode & analisis regresi Laravel
├── README.md                 # Panduan instalasi, arsitektur, dan pengujian
└── AI_USAGE.md               # Transparansi alur kerja sesuai syarat study case
```

## 2. Prinsip Arsitektur MVC, DTO, Entity & OOP

- **Pemisahan Tanggung Jawab (MVC Ketat):**
  - `Controller` hanya menangani parsing HTTP, validasi `DTO`, pemanggilan `Service`, dan serialisasi response. Dilarang menulis query database atau logika bisnis di `Controller`.
  - `DTO` memvalidasi payload masuk secara ketat (`zod`) dan membentuk struktur output yang konsisten.
  - `Entity` merepresentasikan struktur data domain beserta enum status (`Category`, `Sentiment`, `Urgency`, `SyncStatus`).
  - `Repository` membungkus seluruh operasi database (`find`, `upsert`, `update`) agar mudah diuji secara terisolasi.
  - `Service` ditulis dengan pendekatan **OOP** (dependency injection lewat constructor, tanggung jawab tunggal per class).
- **Zero-Boilerplate:**
  - Hindari abstraksi yang tidak dipakai, wrapper berlapis tanpa nilai tambah, atau file kosong.
  - Gunakan utilitas standar (`async` error forwarding, helper retry tunggal) daripada menyalin blok `try/catch` berulang.

## 3. Idempotency & Ketahanan Integrasi

- **Webhook Idempotency:** Field `message_id` memiliki constraint `UNIQUE` di database. Jika webhook dengan `message_id` yang sama dikirim ulang, sistem mengembalikan data insiden yang sudah ada (HTTP `200`, flag `idempotent: true`) tanpa membuat duplikat tiket Notion maupun mengirim WhatsApp ulang.
- **Safe AI Parsing:** Output LLM selalu divalidasi terhadap skema enum ketat. Jika respons LLM rusak, tidak valid JSON, atau di luar enum yang diizinkan, parser otomatis jatuh ke nilai fallback aman tanpa menjatuhkan request.
- **Retry & Error Handling Integrasi Eksternal:** Pemanggilan Notion Sync dan WhatsApp Auto-Reply hanya berjalan untuk urgensi `High` atau `Critical`, dibungkus mekanisme *exponential backoff retry* untuk kegagalan transient (`429`, `500`, `502`, `503`, `timeout`), dan mencatat status sinkronisasi (`PENDING`, `SUCCESS`, `FAILED`, `SKIPPED`) beserta pesan error terakhir agar tim operasional bisa melakukan *re-trigger* manual.

## 4. Standar Seeding Data

- Script seeding (`backend/prisma/seed.ts`) wajib bersifat **idempotent** menggunakan `upsert` berdasarkan `message_id`.
- Menjalankan seeding berulang kali tidak boleh menambah baris duplikat atau merusak data yang sudah dimodifikasi.

## 5. Dokumentasi Kode (Bahasa Indonesia)

- Setiap class, method publik, DTO, dan script penting wajib dilengkapi komentar TSDoc/JSDoc singkat dalam **Bahasa Indonesia** yang menjelaskan **kegunaan, parameter utama, dan efek sampingnya**.
- Hindari komentar yang hanya mengulang sintaks kode.

## 6. Standar UI/UX Dashboard

- Mengikuti gaya **Minimalism & Swiss Style** mengacu referensi antarmuka Stripe Docs: latar putih bersih (`#FFFFFF`), permukaan sekunder (`#F7F9FC`), garis hairline (`#E3E8EE`), teks tinta gelap (`#0A2540` / `#425466`), dan satu aksen utama (`#635BFF`).
- Tanpa gradasi ungu dekoratif, tanpa efek glow, tanpa emoji sebagai ikon (gunakan `lucide-react` dengan ukuran & stroke konsisten), angka menggunakan `tabular-nums`, dan mendukung navigasi keyboard serta kontras minimal 4.5:1.

## 7. Guardrail Kualitas, Commit & Atribusi

- **Linting:** Seluruh file TypeScript/React wajib lolos `npm run lint` (ESLint) dengan nol error.
- **Commitlint:** Setiap pengerjaan sub-poin di `roadmap.md` di-commit menggunakan format **Conventional Commits** (`feat:`, `fix:`, `chore:`, `test:`, `docs:`, `refactor:`) yang divalidasi oleh `commitlint` dan hook `husky`.
- **Atribusi Minimal:** Dilarang menambahkan trailer atribusi atau penanda otomatis pada commit message, komentar kode, maupun dokumentasi teknis. Dokumentasi penggunaan alat bantu hanya dicatat di `AI_USAGE.md` sesuai kebutuhan study case.
