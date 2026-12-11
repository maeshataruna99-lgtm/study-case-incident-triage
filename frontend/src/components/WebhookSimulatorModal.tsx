import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { X } from "lucide-react";
import type { SimulateWebhookPayload } from "../types/incident";

const DEFAULT_SENDER_PHONE = "+6281234567890";
const DEFAULT_CUSTOMER_NAME = "Budi Santoso";
const DEFAULT_MESSAGE_TEXT = "Aplikasi selalu force close saat saya klik tombol bayar!";

function createDefaultMessageId(): string {
  return `MSG-2026-${Math.floor(100 + Math.random() * 900)}`;
}

interface WebhookSimulatorModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: SimulateWebhookPayload) => Promise<void>;
}

/**
 * Modal untuk mengirim payload webhook masuk secara langsung dari dashboard,
 * termasuk simulasi kegagalan HTTP 429/500/timeout dan uji idempotency `message_id`.
 */
export function WebhookSimulatorModal({
  open,
  onClose,
  onSubmit,
}: WebhookSimulatorModalProps) {
  const [messageId, setMessageId] = useState(createDefaultMessageId);
  const [senderPhone, setSenderPhone] = useState(DEFAULT_SENDER_PHONE);
  const [customerName, setCustomerName] = useState(DEFAULT_CUSTOMER_NAME);
  const [messageText, setMessageText] = useState(DEFAULT_MESSAGE_TEXT);
  const [imageUrl, setImageUrl] = useState("");
  const [notionFail, setNotionFail] = useState<"" | "429" | "500" | "timeout">("");
  const [whatsappFail, setWhatsappFail] = useState<"" | "429" | "500" | "timeout">("");
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  function resetForm() {
    setMessageId(createDefaultMessageId());
    setSenderPhone(DEFAULT_SENDER_PHONE);
    setCustomerName(DEFAULT_CUSTOMER_NAME);
    setMessageText(DEFAULT_MESSAGE_TEXT);
    setImageUrl("");
    setNotionFail("");
    setWhatsappFail("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const simulateFailure: SimulateWebhookPayload["simulate_failure"] = {};
      if (notionFail) simulateFailure.notion = notionFail;
      if (whatsappFail) simulateFailure.whatsapp = whatsappFail;

      await onSubmit({
        message_id: messageId.trim(),
        sender_phone: senderPhone.trim(),
        customer_name: customerName.trim(),
        message_text: messageText.trim(),
        ...(imageUrl.trim() ? { image_url: imageUrl.trim() } : {}),
        timestamp: new Date().toISOString(),
        ...(Object.keys(simulateFailure).length > 0 ? { simulate_failure: simulateFailure } : {}),
      });
      resetForm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sim-title">
      <div className="modal-card">
        <div className="modal-header">
          <h3 id="sim-title" className="modal-title">
            Simulate incoming webhook
          </h3>
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Tutup modal"
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
          <div className="form-row-2">
            <div className="field">
              <label htmlFor="sim-message-id">Message ID (Idempotency Key)</label>
              <input
                id="sim-message-id"
                value={messageId}
                onChange={(e) => setMessageId(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="sim-phone">Sender phone</label>
              <input
                id="sim-phone"
                value={senderPhone}
                onChange={(e) => setSenderPhone(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="sim-name">Customer name</label>
            <input
              id="sim-name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="sim-text">Message text</label>
            <textarea
              id="sim-text"
              rows={3}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              required
            />
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="sim-image-url">Screenshot URL (opsional, multimodal)</label>
              <input
                id="sim-image-url"
                placeholder="https://... atau upload gambar"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="sim-image-file">Upload gambar (base64)</label>
              <input
                ref={fileInputRef}
                id="sim-image-file"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleFileUpload}
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="sim-notion-fail">Simulasi gagal Notion</label>
              <select
                id="sim-notion-fail"
                value={notionFail}
                onChange={(e) => setNotionFail(e.target.value as "" | "429" | "500" | "timeout")}
              >
                <option value="">Normal (sukses)</option>
                <option value="429">HTTP 429 Rate limit</option>
                <option value="500">HTTP 500 Upstream error</option>
                <option value="timeout">Timeout</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="sim-wa-fail">Simulasi gagal WhatsApp</label>
              <select
                id="sim-wa-fail"
                value={whatsappFail}
                onChange={(e) => setWhatsappFail(e.target.value as "" | "429" | "500" | "timeout")}
              >
                <option value="">Normal (sukses)</option>
                <option value="429">HTTP 429 Rate limit</option>
                <option value="500">HTTP 500 Upstream error</option>
                <option value="timeout">Timeout</option>
              </select>
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Mengirim..." : "Kirim webhook"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
