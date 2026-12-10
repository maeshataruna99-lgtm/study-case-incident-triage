import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Layers,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
} from "lucide-react";
import { incidentApi } from "./api/incidentApi";
import { IncidentTable } from "./components/IncidentTable";
import { MetricsOverview } from "./components/MetricsOverview";
import { WebhookSimulatorModal } from "./components/WebhookSimulatorModal";
import {
  INCIDENT_CATEGORIES,
  INCIDENT_URGENCIES,
  type IncidentCategory,
  type IncidentItem,
  type IncidentMetrics,
  type IncidentUrgency,
  type SimulateWebhookPayload,
} from "./types/incident";

type ActiveTab = "overview" | "feed" | "failed";

/**
 * Komponen root Operational Monitoring Dashboard bergaya minimalis Stripe Docs.
 */
export function App() {
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [metrics, setMetrics] = useState<IncidentMetrics | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedUrgency, setSelectedUrgency] = useState<IncidentUrgency | "ALL">("ALL");
  const [selectedCategory, setSelectedCategory] = useState<IncidentCategory | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listData, metricsData] = await Promise.all([
        incidentApi.listIncidents({
          urgency: selectedUrgency === "ALL" ? undefined : selectedUrgency,
          category: selectedCategory === "ALL" ? undefined : selectedCategory,
          search: searchQuery || undefined,
        }),
        incidentApi.getMetrics(),
      ]);
      setIncidents(listData);
      setMetrics(metricsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data insiden dari backend.");
    } finally {
      setLoading(false);
    }
  }, [selectedUrgency, selectedCategory, searchQuery]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    function handleKeydown(event: KeyboardEvent) {
      if (
        event.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, []);

  async function handleOverrideCategory(id: string, category: IncidentCategory) {
    setBusyId(id);
    setError(null);
    try {
      await incidentApi.overrideCategory(id, category);
      setNotice(`Kategori berhasil diubah menjadi "${category}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah kategori.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRetrySync(id: string, target: "notion" | "whatsapp" | "all") {
    setBusyId(id);
    setError(null);
    try {
      await incidentApi.retrySync(id, target);
      setNotice("Sinkronisasi ulang berhasil dijalankan.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal melakukan retry sinkronisasi.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSimulateWebhook(payload: SimulateWebhookPayload) {
    setError(null);
    const result = await incidentApi.sendWebhook(payload);
    setNotice(
      result.idempotent
        ? `Idempotent hit: ${result.data.message_id} sudah ada, tidak memicu duplikasi.`
        : `Webhook ${result.data.message_id} diproses (${result.data.urgency} / ${result.data.category}).`,
    );
    await loadData();
  }

  const displayedIncidents =
    activeTab === "failed"
      ? incidents.filter(
          (item) =>
            item.integrations.notion.status === "FAILED" ||
            item.integrations.whatsapp.status === "FAILED",
        )
      : incidents;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">triage</span>
          <span className="brand-sub">CONSOLE</span>
        </div>

        <label className="search-box" aria-label="Cari insiden">
          <Search size={15} strokeWidth={1.5} aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            placeholder="Cari message ID, nama pelanggan, atau keluhan"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <span className="keycap">/</span>
        </label>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn"
            onClick={() => void loadData()}
            disabled={loading}
          >
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setSimulatorOpen(true)}
          >
            <Send size={14} strokeWidth={1.5} aria-hidden="true" />
            Simulate webhook
          </button>
        </div>
      </header>

      <nav className="subnav" aria-label="Navigasi utama">
        <div className="subnav-tabs">
          <button
            type="button"
            className={`subnav-tab ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            Overview
          </button>
          <button
            type="button"
            className={`subnav-tab ${activeTab === "feed" ? "active" : ""}`}
            onClick={() => setActiveTab("feed")}
          >
            Incident feed
          </button>
          <button
            type="button"
            className={`subnav-tab ${activeTab === "failed" ? "active" : ""}`}
            onClick={() => setActiveTab("failed")}
          >
            Failed syncs ({metrics?.failedSyncCount ?? 0})
          </button>
        </div>

        <div className="status-meta">
          <span className="live-dot" aria-hidden="true" />
          <span>REST API connected</span>
        </div>
      </nav>

      <div className="workspace">
        <aside className="sidebar" aria-label="Filter cepat">
          <div className="sidebar-group">
            <p className="sidebar-label">OPERATIONS</p>
            <button
              type="button"
              className={`sidebar-item ${activeTab === "overview" ? "active" : ""}`}
              onClick={() => setActiveTab("overview")}
            >
              <span className="sidebar-item-left">
                <Activity size={16} strokeWidth={1.5} aria-hidden="true" />
                Overview
              </span>
              <span className="sidebar-count">{metrics?.totalMessages ?? 0}</span>
            </button>
            <button
              type="button"
              className={`sidebar-item ${activeTab === "failed" ? "active" : ""}`}
              onClick={() => setActiveTab("failed")}
            >
              <span className="sidebar-item-left">
                <AlertTriangle size={16} strokeWidth={1.5} aria-hidden="true" />
                Failed syncs
              </span>
              <span className="sidebar-count">{metrics?.failedSyncCount ?? 0}</span>
            </button>
          </div>

          <div className="sidebar-group">
            <p className="sidebar-label">URGENCY</p>
            <button
              type="button"
              className={`sidebar-item ${selectedUrgency === "ALL" ? "active" : ""}`}
              onClick={() => setSelectedUrgency("ALL")}
            >
              <span className="sidebar-item-left">
                <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />
                All levels
              </span>
              <span className="sidebar-count">{metrics?.totalMessages ?? 0}</span>
            </button>
            {INCIDENT_URGENCIES.map((level) => (
              <button
                key={level}
                type="button"
                className={`sidebar-item ${selectedUrgency === level ? "active" : ""}`}
                onClick={() => setSelectedUrgency(level)}
              >
                <span className="sidebar-item-left">{level}</span>
                <span className="sidebar-count">{metrics?.urgencyDistribution[level] ?? 0}</span>
              </button>
            ))}
          </div>

          <div className="sidebar-group">
            <p className="sidebar-label">CATEGORIES</p>
            <button
              type="button"
              className={`sidebar-item ${selectedCategory === "ALL" ? "active" : ""}`}
              onClick={() => setSelectedCategory("ALL")}
            >
              <span className="sidebar-item-left">
                <Layers size={16} strokeWidth={1.5} aria-hidden="true" />
                All categories
              </span>
              <span className="sidebar-count">{metrics?.totalMessages ?? 0}</span>
            </button>
            {INCIDENT_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                className={`sidebar-item ${selectedCategory === category ? "active" : ""}`}
                onClick={() => setSelectedCategory(category)}
              >
                <span className="sidebar-item-left">{category}</span>
                <span className="sidebar-count">
                  {metrics?.categoryDistribution[category] ?? 0}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <main className="main-content">
          <div className="breadcrumb" aria-label="Breadcrumb">
            <span>Operations</span>
            <span>/</span>
            <span>Incident triage</span>
            <span>/</span>
            <span>{activeTab === "failed" ? "Failed syncs" : "Overview"}</span>
          </div>

          <div className="page-header">
            <h1 className="page-title">Incident triage console</h1>
            <p className="page-subtitle">
              Pantau klasifikasi pesan pelanggan berbasis AI, status eskalasi Notion dan WhatsApp,
              serta lakukan koreksi kategori atau retry sinkronisasi secara terpusat.
            </p>
          </div>

          {error && (
            <div className="banner banner-error" role="alert">
              <span>{error}</span>
              <button type="button" className="btn btn-sm" onClick={() => setError(null)}>
                Tutup
              </button>
            </div>
          )}

          {notice && (
            <div className="banner" role="status">
              <span>{notice}</span>
              <button type="button" className="btn btn-sm" onClick={() => setNotice(null)}>
                Tutup
              </button>
            </div>
          )}

          {activeTab === "overview" && <MetricsOverview metrics={metrics} loading={loading} />}

          <IncidentTable
            incidents={displayedIncidents}
            selectedUrgency={selectedUrgency}
            onSelectUrgency={setSelectedUrgency}
            onOverrideCategory={handleOverrideCategory}
            onRetrySync={handleRetrySync}
            busyId={busyId}
          />
        </main>
      </div>

      <WebhookSimulatorModal
        open={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        onSubmit={handleSimulateWebhook}
      />
    </div>
  );
}

export default App;
