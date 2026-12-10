import { RotateCw } from "lucide-react";
import {
  INCIDENT_CATEGORIES,
  INCIDENT_URGENCIES,
  type IncidentCategory,
  type IncidentItem,
  type IncidentUrgency,
  type SyncStatus,
} from "../types/incident";

interface IncidentTableProps {
  incidents: IncidentItem[];
  selectedUrgency: IncidentUrgency | "ALL";
  onSelectUrgency: (urgency: IncidentUrgency | "ALL") => void;
  onOverrideCategory: (id: string, category: IncidentCategory) => Promise<void>;
  onRetrySync: (id: string, target: "notion" | "whatsapp" | "all") => Promise<void>;
  busyId: string | null;
}

/**
 * Memetakan tingkat urgensi ke kelas CSS badge yang kontras.
 */
function urgencyClass(urgency: IncidentUrgency): string {
  switch (urgency) {
    case "Critical":
      return "badge badge-critical";
    case "High":
      return "badge badge-high";
    case "Medium":
      return "badge badge-medium";
    default:
      return "badge badge-low";
  }
}

/**
 * Memetakan status sinkronisasi integrasi ke kelas CSS badge.
 */
function syncBadgeClass(status: SyncStatus): string {
  if (status === "SUCCESS") return "badge badge-success";
  if (status === "FAILED") return "badge badge-failed";
  return "badge badge-skipped";
}

/**
 * Tabel Incident Feed dengan filter urgensi, manual override kategori inline,
 * serta aksi retry untuk sinkronisasi Notion/WhatsApp yang gagal.
 */
export function IncidentTable({
  incidents,
  selectedUrgency,
  onSelectUrgency,
  onOverrideCategory,
  onRetrySync,
  busyId,
}: IncidentTableProps) {
  return (
    <section aria-labelledby="feed-heading">
      <div className="feed-toolbar">
        <h2 id="feed-heading" className="section-heading" style={{ margin: 0 }}>
          Incident feed
        </h2>

        <div className="filter-pills" role="group" aria-label="Filter urgensi">
          <button
            type="button"
            className={`filter-pill ${selectedUrgency === "ALL" ? "active" : ""}`}
            onClick={() => onSelectUrgency("ALL")}
          >
            All urgencies
          </button>
          {INCIDENT_URGENCIES.map((level) => (
            <button
              key={level}
              type="button"
              className={`filter-pill ${selectedUrgency === level ? "active" : ""}`}
              onClick={() => onSelectUrgency(level)}
            >
              {level}
            </button>
          ))}
        </div>
      </div>

      <div className="table-wrap">
        {incidents.length === 0 ? (
          <div className="empty-state">
            Tidak ada insiden yang cocok dengan filter saat ini. Kirim payload melalui tombol
            Simulate webhook untuk menguji alur triage.
          </div>
        ) : (
          <table className="incident-table">
            <thead>
              <tr>
                <th>Pelanggan &amp; ID</th>
                <th>Ringkasan AI &amp; Pesan</th>
                <th>Kategori (Override)</th>
                <th>Urgensi</th>
                <th>Sinkronisasi Integrasi</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((item) => {
                const isBusy = busyId === item.id;
                const hasFailedSync =
                  item.integrations.notion.status === "FAILED" ||
                  item.integrations.whatsapp.status === "FAILED";

                return (
                  <tr key={item.id}>
                    <td>
                      <div className="msg-id">{item.message_id}</div>
                      <div className="customer-meta">{item.customer_name}</div>
                      <div className="phone-meta">{item.sender_phone}</div>
                    </td>

                    <td>
                      <p className="summary-text">{item.summary}</p>
                      <p className="raw-message">"{item.message_text}"</p>
                      {item.image_url && (
                        <div style={{ marginTop: 8 }}>
                          <img
                            src={item.image_url}
                            alt={`Lampiran insiden ${item.message_id}`}
                            style={{
                              width: 72,
                              height: 48,
                              objectFit: "cover",
                              borderRadius: 6,
                              border: "1px solid var(--border-hairline)",
                            }}
                          />
                        </div>
                      )}
                    </td>

                    <td>
                      <div>
                        <span className="badge badge-category">{item.category}</span>
                      </div>
                      <select
                        aria-label={`Ubah kategori untuk ${item.message_id}`}
                        className="category-select"
                        value={item.category}
                        disabled={isBusy}
                        onChange={(e) =>
                          void onOverrideCategory(item.id, e.target.value as IncidentCategory)
                        }
                      >
                        {INCIDENT_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                      {item.is_category_overridden && (
                        <div className="override-tag">
                          Override (asal: {item.original_category})
                        </div>
                      )}
                    </td>

                    <td>
                      <span className={urgencyClass(item.urgency)}>{item.urgency}</span>
                      <div className="sentiment-meta">{item.sentiment}</div>
                    </td>

                    <td>
                      <div className="sync-stack">
                        <div>
                          <div className="sync-row">
                            <span className="sync-label">Notion</span>
                            <span className={syncBadgeClass(item.integrations.notion.status)}>
                              {item.integrations.notion.status}
                            </span>
                          </div>
                          {item.integrations.notion.ticket_id && (
                            <div className="phone-meta">{item.integrations.notion.ticket_id}</div>
                          )}
                          {item.integrations.notion.last_error && (
                            <div className="sync-error">{item.integrations.notion.last_error}</div>
                          )}
                        </div>

                        <div>
                          <div className="sync-row">
                            <span className="sync-label">WhatsApp</span>
                            <span className={syncBadgeClass(item.integrations.whatsapp.status)}>
                              {item.integrations.whatsapp.status}
                            </span>
                          </div>
                          {item.integrations.whatsapp.message_ref && (
                            <div className="phone-meta">
                              {item.integrations.whatsapp.message_ref}
                            </div>
                          )}
                          {item.integrations.whatsapp.last_error && (
                            <div className="sync-error">
                              {item.integrations.whatsapp.last_error}
                            </div>
                          )}
                        </div>

                        {hasFailedSync && (
                          <div className="retry-actions">
                            {item.integrations.notion.status === "FAILED" && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => void onRetrySync(item.id, "notion")}
                              >
                                <RotateCw size={13} strokeWidth={1.5} aria-hidden="true" />
                                Retry Notion
                              </button>
                            )}
                            {item.integrations.whatsapp.status === "FAILED" && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => void onRetrySync(item.id, "whatsapp")}
                              >
                                <RotateCw size={13} strokeWidth={1.5} aria-hidden="true" />
                                Retry WA
                              </button>
                            )}
                            {item.integrations.notion.status === "FAILED" &&
                              item.integrations.whatsapp.status === "FAILED" && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={isBusy}
                                  onClick={() => void onRetrySync(item.id, "all")}
                                >
                                  <RotateCw size={13} strokeWidth={1.5} aria-hidden="true" />
                                  {isBusy ? "Retrying..." : "Retry all"}
                                </button>
                              )}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
