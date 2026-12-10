import { INCIDENT_CATEGORIES, type IncidentMetrics } from "../types/incident";

interface MetricsOverviewProps {
  metrics: IncidentMetrics | null;
  loading: boolean;
}

/**
 * Menampilkan ringkasan metrik operasional: total pesan masuk, tiket urgensi High/Critical,
 * antrean sinkronisasi gagal, dan distribusi kategori insiden.
 */
export function MetricsOverview({ metrics }: MetricsOverviewProps) {
  const isInitialLoad = metrics === null;
  const total = metrics?.totalMessages ?? 0;
  const highCritical = metrics?.highCriticalCount ?? 0;
  const failedSync = metrics?.failedSyncCount ?? 0;
  const highRatio = total > 0 ? Math.round((highCritical / total) * 100) : 0;

  return (
    <section aria-labelledby="overview-heading">
      <h2 id="overview-heading" className="section-heading">
        Overview
      </h2>

      <div className="metrics-grid">
        <article className="metric-card">
          <div className="metric-label">Total pesan masuk</div>
          <div className="metric-value">{isInitialLoad ? "--" : total}</div>
          <div className="metric-meta">Semua payload webhook tervalidasi di database</div>
        </article>

        <article className="metric-card">
          <div className="metric-label">Tiket High &amp; Critical</div>
          <div className="metric-value accent">{isInitialLoad ? "--" : highCritical}</div>
          <div className="metric-meta">{highRatio}% dari total memicu eskalasi otomatis</div>
        </article>

        <article className="metric-card">
          <div className="metric-label">Sinkronisasi gagal</div>
          <div className={`metric-value ${failedSync > 0 ? "critical" : ""}`}>
            {isInitialLoad ? "--" : failedSync}
          </div>
          <div className="metric-meta">
            {failedSync > 0
              ? "Perlu retry manual untuk Notion atau WhatsApp"
              : "Seluruh integrasi aktif berjalan normal"}
          </div>
        </article>
      </div>

      <div className="distribution-card">
        <div className="distribution-header">
          <h3 className="distribution-title">Distribusi kategori insiden</h3>
          <span className="phone-meta">total {total} tiket</span>
        </div>

        <div className="distribution-rows">
          {INCIDENT_CATEGORIES.map((category) => {
            const count = metrics?.categoryDistribution[category] ?? 0;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;

            return (
              <div key={category} className="dist-row">
                <div className="dist-row-head">
                  <span>{category}</span>
                  <span className="dist-count">
                    {count} ({pct}%)
                  </span>
                </div>
                <div className="dist-track" aria-hidden="true">
                  <div className="dist-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
