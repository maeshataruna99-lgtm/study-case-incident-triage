import { ChevronLeft, ChevronRight, Filter, RotateCcw, RotateCw } from "lucide-react";
import {
  INCIDENT_CATEGORIES,
  INCIDENT_URGENCIES,
  type IncidentCategory,
  type IncidentItem,
  type IncidentUrgency,
  type SyncFilter,
  type SyncStatus,
} from "../types/incident";

interface IncidentTableProps {
  incidents: IncidentItem[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
  isFetching: boolean;
  selectedUrgency: IncidentUrgency | "ALL";
  selectedCategory: IncidentCategory | "ALL";
  selectedSyncStatus: SyncFilter;
  hasActiveFilters: boolean;
  onSelectUrgency: (urgency: IncidentUrgency | "ALL") => void;
  onSelectCategory: (category: IncidentCategory | "ALL") => void;
  onSelectSyncStatus: (status: SyncFilter) => void;
  onResetFilters: () => void;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  onOverrideCategory: (id: string, category: IncidentCategory) => Promise<void>;
  onRetrySync: (id: string, target: "notion" | "whatsapp" | "all") => Promise<void>;
  busyId: string | null;
  highlightedId?: string | null;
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
 * Tabel Incident Feed dengan panel filter terstruktur (urgensi, kategori, status sync),
 * pagination penuh, manual override kategori inline, dan aksi retry per integrasi.
 */
export function IncidentTable({
  incidents,
  totalCount,
  page,
  limit,
  totalPages,
  isFetching,
  selectedUrgency,
  selectedCategory,
  selectedSyncStatus,
  hasActiveFilters,
  onSelectUrgency,
  onSelectCategory,
  onSelectSyncStatus,
  onResetFilters,
  onPageChange,
  onLimitChange,
  onOverrideCategory,
  onRetrySync,
  busyId,
  highlightedId,
}: IncidentTableProps) {
  const startItem = totalCount === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, totalCount);
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1);

  return (
    <section aria-labelledby="feed-heading">
      <div className="feed-header-row">
        <div className="feed-heading-group">
          <h2 id="feed-heading" className="section-heading" style={{ margin: 0 }}>
            Incident feed
          </h2>
          <span className="phone-meta">
            {totalCount} hasil{isFetching ? " · memuat..." : ""}
          </span>
        </div>

        {hasActiveFilters && (
          <button type="button" className="btn btn-sm" onClick={onResetFilters}>
            <RotateCcw size={13} strokeWidth={1.5} aria-hidden="true" />
            Reset filter
          </button>
        )}
      </div>

      {/* Panel Filtering Terstruktur bergaya Stripe Docs */}
      <div className="filter-bar-card" role="region" aria-label="Kontrol filter insiden">
        <div className="filter-group">
          <span className="filter-group-label">
            <Filter size={13} strokeWidth={1.5} aria-hidden="true" />
            Urgensi
          </span>
          <div className="segmented-control" role="group" aria-label="Filter urgensi">
            <button
              type="button"
              className={`seg-btn ${selectedUrgency === "ALL" ? "active" : ""}`}
              onClick={() => onSelectUrgency("ALL")}
            >
              Semua
            </button>
            {INCIDENT_URGENCIES.map((level) => (
              <button
                key={level}
                type="button"
                className={`seg-btn ${selectedUrgency === level ? "active" : ""}`}
                onClick={() => onSelectUrgency(level)}
              >
                {level}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-selects">
          <label className="filter-select-field">
            <span className="filter-group-label">Kategori</span>
            <select
              aria-label="Filter berdasarkan kategori"
              className="category-select"
              value={selectedCategory}
              onChange={(e) => onSelectCategory(e.target.value as IncidentCategory | "ALL")}
            >
              <option value="ALL">Semua kategori</option>
              {INCIDENT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-select-field">
            <span className="filter-group-label">Status sync</span>
            <select
              aria-label="Filter berdasarkan status sinkronisasi"
              className="category-select"
              value={selectedSyncStatus}
              onChange={(e) => onSelectSyncStatus(e.target.value as SyncFilter)}
            >
              <option value="ALL">Semua status</option>
              <option value="FAILED">Gagal (perlu retry)</option>
              <option value="SUCCESS">Berhasil tersinkron</option>
              <option value="SKIPPED">Skipped (Low/Medium)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="table-wrap">
        {incidents.length === 0 ? (
          <div className="empty-state">
            Tidak ada insiden yang cocok dengan filter saat ini. Coba reset filter atau kirim
            payload baru melalui tombol Simulate webhook.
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
                  <tr
                    key={item.id}
                    id={`incident-row-${item.id}`}
                    className={highlightedId === item.id ? "row-highlighted" : undefined}
                  >
                    <td>
                      <div className="msg-id">{item.message_id}</div>
                      <div className="customer-meta">{item.customer_name}</div>
                      <div className="phone-meta">{item.sender_phone}</div>
                      <div className="phone-meta" style={{ marginTop: 4 }}>
                        AI: {item.ai_provider_used}
                      </div>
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

        {/* Bar Pagination */}
        <div className="pagination-bar" role="navigation" aria-label="Navigasi halaman insiden">
          <div className="pagination-meta">
            <span>
              Menampilkan <strong>{startItem}</strong>–<strong>{endItem}</strong> dari{" "}
              <strong>{totalCount}</strong> insiden
            </span>
            <label className="per-page-select">
              <span>Per halaman</span>
              <select
                aria-label="Jumlah baris per halaman"
                className="category-select"
                value={limit}
                onChange={(e) => onLimitChange(Number(e.target.value))}
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
              </select>
            </label>
          </div>

          <div className="pagination-controls">
            <button
              type="button"
              className="btn btn-sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />
              Sebelumnya
            </button>

            <div className="page-numbers">
              {pageNumbers.map((num) => (
                <button
                  key={num}
                  type="button"
                  className={`page-btn ${num === page ? "active" : ""}`}
                  aria-current={num === page ? "page" : undefined}
                  onClick={() => onPageChange(num)}
                >
                  {num}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Berikutnya
              <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
