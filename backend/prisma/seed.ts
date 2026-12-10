import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Data awal realistis lintas kategori dan urgensi untuk demonstrasi dashboard.
 * Seluruh baris memakai `messageId` unik agar proses seeding bersifat idempotent.
 */
const SEED_INCIDENTS = [
  {
    messageId: "MSG-2026-001",
    senderPhone: "+6281234567890",
    customerName: "Budi Santoso",
    messageText: "Aplikasi selalu force close saat saya klik tombol bayar!",
    receivedAt: new Date("2026-11-30T10:00:00Z"),
    category: "Bug/Technical Issue",
    originalCategory: "Bug/Technical Issue",
    sentiment: "Negative",
    urgency: "Critical",
    summary:
      "Aplikasi mengalami force close saat pengguna menekan tombol pembayaran. Segera investigasi crash pada alur checkout dan konfirmasi ke pelanggan.",
    aiProviderUsed: "mock",
    notionSyncStatus: "SUCCESS",
    notionTicketId: "NTN-2026-001",
    notionLastError: null,
    notionRetryCount: 0,
    whatsappSyncStatus: "SUCCESS",
    whatsappMessageRef: "WA-2026-001",
    whatsappLastError: null,
    whatsappRetryCount: 0,
  },
  {
    messageId: "MSG-2026-002",
    senderPhone: "+6281198765432",
    customerName: "Siti Rahmawati",
    messageText: "Saldo saya terpotong dua kali untuk invoice #INV-9921 tapi status masih pending.",
    receivedAt: new Date("2026-11-30T10:18:00Z"),
    category: "Billing",
    originalCategory: "Billing",
    sentiment: "Negative",
    urgency: "High",
    summary:
      "Pelanggan melaporkan pendebetan ganda pada invoice #INV-9921 dengan status masih pending. Lakukan rekonsiliasi transaksi dan proses pengembalian dana.",
    aiProviderUsed: "mock",
    notionSyncStatus: "FAILED",
    notionTicketId: null,
    notionLastError: "HTTP 429: Notion API rate limit exceeded setelah 3 percobaan",
    notionRetryCount: 3,
    whatsappSyncStatus: "SUCCESS",
    whatsappMessageRef: "WA-2026-002",
    whatsappLastError: null,
    whatsappRetryCount: 1,
  },
  {
    messageId: "MSG-2026-003",
    senderPhone: "+6285712340099",
    customerName: "Dimas Pratama",
    messageText: "Apakah bisa ditambahkan fitur export laporan transaksi ke CSV bulanan?",
    receivedAt: new Date("2026-11-30T11:05:00Z"),
    category: "Feature Request",
    originalCategory: "Feature Request",
    sentiment: "Positive",
    urgency: "Low",
    summary:
      "Pelanggan mengusulkan fitur ekspor laporan transaksi bulanan ke format CSV. Catat ke backlog produk untuk evaluasi prioritas.",
    aiProviderUsed: "mock",
    notionSyncStatus: "SKIPPED",
    notionTicketId: null,
    notionLastError: null,
    notionRetryCount: 0,
    whatsappSyncStatus: "SKIPPED",
    whatsappMessageRef: null,
    whatsappLastError: null,
    whatsappRetryCount: 0,
  },
  {
    messageId: "MSG-2026-004",
    senderPhone: "+6287800112233",
    customerName: "Nadia Kusuma",
    messageText: "Halaman riwayat pesanan loading sangat lambat lebih dari 20 detik sejak pagi ini.",
    receivedAt: new Date("2026-11-30T11:42:00Z"),
    category: "Bug/Technical Issue",
    originalCategory: "Bug/Technical Issue",
    sentiment: "Negative",
    urgency: "High",
    summary:
      "Halaman riwayat pesanan mengalami latensi tinggi melebihi 20 detik. Periksa performa query database dan indeks tabel pesanan.",
    aiProviderUsed: "mock",
    notionSyncStatus: "SUCCESS",
    notionTicketId: "NTN-2026-004",
    notionLastError: null,
    notionRetryCount: 0,
    whatsappSyncStatus: "FAILED",
    whatsappMessageRef: null,
    whatsappLastError: "HTTP 500: WhatsApp gateway upstream error setelah 3 percobaan",
    whatsappRetryCount: 3,
  },
  {
    messageId: "MSG-2026-005",
    senderPhone: "+6281355667788",
    customerName: "Hendra Wijaya",
    messageText: "Jam operasional layanan customer support hari Sabtu sampai jam berapa ya?",
    receivedAt: new Date("2026-11-30T12:15:00Z"),
    category: "General Inquiry",
    originalCategory: "General Inquiry",
    sentiment: "Neutral",
    urgency: "Low",
    summary:
      "Pelanggan menanyakan jam operasional layanan dukungan pada hari Sabtu. Kirim informasi jadwal operasional resmi.",
    aiProviderUsed: "mock",
    notionSyncStatus: "SKIPPED",
    notionTicketId: null,
    notionLastError: null,
    notionRetryCount: 0,
    whatsappSyncStatus: "SKIPPED",
    whatsappMessageRef: null,
    whatsappLastError: null,
    whatsappRetryCount: 0,
  },
  {
    messageId: "MSG-2026-006",
    senderPhone: "+6281990011224",
    customerName: "Rina Oktaviani",
    messageText: "Kode voucher promo akhir bulan tidak bisa dipakai di halaman pembayaran.",
    receivedAt: new Date("2026-11-30T13:00:00Z"),
    category: "Billing",
    originalCategory: "Billing",
    sentiment: "Negative",
    urgency: "Medium",
    summary:
      "Pengguna gagal menerapkan kode voucher promo akhir bulan saat checkout. Validasi aturan eligibilitas voucher dan periode aktifnya.",
    aiProviderUsed: "mock",
    notionSyncStatus: "SKIPPED",
    notionTicketId: null,
    notionLastError: null,
    notionRetryCount: 0,
    whatsappSyncStatus: "SKIPPED",
    whatsappMessageRef: null,
    whatsappLastError: null,
    whatsappRetryCount: 0,
  },
];

/**
 * Menjalankan seeding data secara idempotent menggunakan upsert berdasarkan `messageId`.
 * Menjalankan script ini berulang kali aman dan tidak menimpa perubahan operasional.
 */
async function main(): Promise<void> {
  let createdOrExisting = 0;

  for (const item of SEED_INCIDENTS) {
    await prisma.incident.upsert({
      where: { messageId: item.messageId },
      update: {},
      create: {
        ...item,
        rawPayload: {
          message_id: item.messageId,
          sender_phone: item.senderPhone,
          customer_name: item.customerName,
          message_text: item.messageText,
          timestamp: item.receivedAt.toISOString(),
        },
      },
    });
    createdOrExisting += 1;
  }

  console.info(`[seed] Selesai memproses ${createdOrExisting} data insiden secara idempotent.`);
}

main()
  .catch((error) => {
    console.error("[seed] Gagal menjalankan seeder:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
