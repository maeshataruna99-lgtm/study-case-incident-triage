# Code Review & Regression Analysis (`OrderStatusController::updateStatus`)

Dokumen ini berisi hasil tinjauan kode (*code review*) dan analisis dampak regresi terhadap rancangan *Pull Request* pada aplikasi Laravel eksisting sebelum disetujui untuk rilis ke *production*.

---

## 1. Validasi Alur Logika & Risiko Production

Jika pemanggilan `$this->aiTriageClient->notifyIncident(...)` langsung dirilis secara sinkron seperti pada potongan kode PR, terdapat beberapa risiko teknis kritis yang dapat mengganggu fitur utama `updateStatus`:

1. **Blocking Synchronous Call & Cascading Failure (Worker Exhaustion):**
   - Pemanggilan HTTP ke layanan AI Triage dilakukan langsung di dalam siklus request-response `updateStatus`.
   - Jika layanan AI Triage mengalami latensi tinggi (misalnya menunggu respons LLM 5–15 detik) atau *down*, setiap request `updateStatus` ikut menggantung hingga PHP-FPM worker pool habis dan melumpuhkan endpoint lain di aplikasi utama.
2. **Unhandled Exception & Inkonsistensi State (Partial Failure):**
   - Tidak ada blok `try/catch` maupun batas *timeout* eksplisit di sekitar `notifyIncident(...)`.
   - Urutan eksekusi saat ini: `$order->save()` sudah ter-commit ke database dan `NotificationService::sendWhatsApp()` sudah terkirim, **baru** memanggil `notifyIncident(...)`. Jika `notifyIncident` melempar exception (HTTP 500/timeout), klien menerima respons error `500` padahal status pesanan sebenarnya sudah berubah di database. Klien yang melakukan retry dapat memicu efek samping berulang.
3. **Unfiltered Trigger (Over-Notification & Quota Exhaustion):**
   - `notifyIncident(...)` dipanggil tanpa kondisi transisi status. Artinya setiap perubahan status normal (misalnya `pending -> paid`, `packed -> shipped`) atau pembaruan berulang dengan status sama tetap dikirim ke layanan AI Triage, memboroskan biaya/kuota LLM serta memenuhi dashboard operasional dengan *noise*.
4. **Celah Validasi Input & Kontrak Payload:**
   - `$request->input('status')` langsung ditulis ke `$order->status` tanpa validasi enum status yang sah (berisiko menyimpan `null` atau string tidak valid).
   - Payload yang dikirim ke `notifyIncident` (`order_id`, `customer_phone`, `status`) belum menyertakan `message_id` (idempotency key), `customer_name`, maupun `timestamp` sesuai kontrak webhook AI Triage.
   - Temuan minor kode eksisting: string `"Halo{$order->customer_name}, ..."` kehilangan spasi setelah kata `Halo`.

---

## 2. Dampak Regresi & Pengalaman Pelanggan

Integrasi baru ini menimbulkan risiko regresi langsung pada kanal notifikasi WhatsApp eksisting:

1. **Double WhatsApp Notification (Tabrakan Pesan):**
   - Ketika status berubah menjadi `delayed` (`$order->status === 'delayed' && $oldStatus !== 'delayed'`), sistem Laravel mengirim pesan keterlambatan melalui `NotificationService::sendWhatsApp(...)`.
   - Sesaat kemudian, `notifyIncident(...)` memicu layanan AI Triage. Jika AI Triage mengklasifikasikan insiden keterlambatan sebagai `High` atau `Critical`, layanan tersebut juga memicu **WhatsApp Auto-Reply** ke nomor `$order->customer_phone` yang sama.
   - Pelanggan menerima **dua pesan otomatis berturut-turut** dalam hitungan detik dari nomor bisnis yang sama dengan redaksi berbeda.
2. **Kontradiksi Konteks & Risiko Spam/Opt-Out:**
   - Pesan pertama menginformasikan keterlambatan pesanan secara spesifik, sementara pesan kedua bernada konfirmasi tiket keluhan padahal pelanggan mungkin belum pernah mengirim keluhan. Hal ini membingungkan pelanggan dan meningkatkan risiko nomor WhatsApp bisnis dilaporkan sebagai spam atau terkena *rate limit*.
3. **Duplikasi Insiden & Balasan saat Retry:**
   - Karena tidak ada *idempotency key* pada payload `notifyIncident`, percobaan ulang request `updateStatus` (misalnya akibat timeout sebelumnya) berpotensi menciptakan tiket Notion ganda dan memicu balasan WhatsApp berulang.

---

## 3. Checklist Validasi Pre-Release & Saran Perbaikan Arsitektur

Sebelum PR ini disetujui untuk *merge* dan rilis ke *production*, developer Laravel perlu memenuhi poin arsitektur dan verifikasi berikut:

### Saran Perbaikan Arsitektur
- **Pindahkan ke Asynchronous Queue Job:** Ganti pemanggilan sinkron `notifyIncident(...)` menjadi Laravel Queue Job (misalnya `NotifyAiTriageJob::dispatch(...)->afterCommit()`), lengkap dengan konfigurasi `$tries`, *exponential backoff*, dan pencatatan ke `failed_jobs` (Dead Letter Queue).
- **Batasi Kondisi Transisi (Guard Clause):** Hanya kirim event ke AI Triage pada transisi status yang benar-benar relevan sebagai insiden (misalnya berubah menjadi `delayed`, `failed`, atau `disputed`, dan `$order->status !== $oldStatus`).
- **Terapkan Idempotency Key Deterministik:** Sertakan kunci unik per transisi status (misalnya `message_id: "ORD-{$order->id}-{$order->status}-{$order->updated_at->timestamp}"`) agar retry queue tidak menciptakan duplikat tiket di AI Triage/Notion.
- **Koordinasi Kanal WhatsApp (Anti-Double Message):**
  - Tambahkan flag kontrak eksplisit seperti `suppress_whatsapp_auto_reply: true` pada payload dari sistem internal Laravel ketika notifikasi WhatsApp sudah dikirim oleh `NotificationService`, **atau**
  - Pusatkan seluruh pengiriman WhatsApp melalui satu *Notification Orchestrator* dengan *cooldown/deduplication window* per nomor pelanggan + `order_id`.
- **Ketahanan HTTP Client & Isolasi Error:** Pasang `connectTimeout` (misalnya 2 detik) dan `timeout` (misalnya 3–5 detik) pada `AiTriageClient`, bungkus dengan error logging terstruktur, dan sediakan *feature flag* (`FEATURE_AI_TRIAGE_SYNC_ENABLED`) untuk *kill-switch* cepat tanpa redeploy.
- **Validasi Input & Perbaikan Minor:** Gunakan `FormRequest` untuk memvalidasi enum `status` + otorisasi aksi, serta perbaiki spasi pada template `"Halo {$order->customer_name}, ..."`.

### Checklist Validasi Pre-Release (QA & Engineering)
- [ ] **Resilience Test (AI Triage Down / Timeout):** Simulasikan layanan AI Triage mengembalikan HTTP `500` atau timeout 10 detik; pastikan `updateStatus` tetap mengembalikan HTTP `200` dalam waktu respons normal (< 300 ms) dan job gagal masuk antrean retry.
- [ ] **No-Regression WhatsApp Test:** Uji transisi status `processing -> delayed`; pastikan pelanggan hanya menerima **tepat 1** pesan WhatsApp (tidak terjadi *double reply* antara Laravel dan AI Triage).
- [ ] **Non-Incident Transition Test:** Uji transisi status normal (`pending -> paid -> shipped`); pastikan AI Triage tidak dipanggil untuk status non-insiden.
- [ ] **Idempotency Test:** Kirim ulang request atau eksekusi ulang job untuk transisi yang sama; pastikan tidak ada tiket Notion ganda maupun pesan WhatsApp ganda.
- [ ] **Validation & Auth Test:** Uji payload status tidak valid/kosong; pastikan ditolak dengan HTTP `422` sebelum menyentuh database.
- [ ] **Observability & Rollback:** Pastikan metrik latensi `updateStatus`, jumlah `failed_jobs`, dan *feature flag* kill-switch terverifikasi di *staging* sebelum aktivasi di *production*.
