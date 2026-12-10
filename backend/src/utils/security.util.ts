/**
 * Menyensor kredensial dan token rahasia (API key, Bearer token, query `?key=`, URL database)
 * sebelum pesan error dicatat ke log atau disimpan ke kolom `last_error`.
 */
export function redactSecrets(input: string): string {
  return input
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, "$1[REDACTED]")
    .replace(/\b(sk-[A-Za-z0-9_-]{8,})\b/g, "[REDACTED_KEY]")
    .replace(/\b(AIza[0-9A-Za-z_-]{16,})\b/g, "[REDACTED_KEY]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+(@)/gi, "$1[REDACTED]$2");
}

/**
 * Membersihkan teks input pelanggan dari karakter kontrol dan tag penutup delimiter
 * agar tidak dapat memecah batas isolasi data pada prompt LLM (anti prompt-injection).
 */
export function sanitizeUntrustedText(input: string): string {
  const withoutControls = Array.from(input)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127);
    })
    .join("");

  return withoutControls
    .replace(/<\/?untrusted_customer_message>/gi, "[stripped-tag]")
    .trim();
}
