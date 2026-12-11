import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Cpu,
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
  type AiModelsState,
  type IncidentCategory,
  type IncidentItem,
  type IncidentMetrics,
  type IncidentUrgency,
  type SimulateWebhookPayload,
  type SyncFilter,
} from "./types/incident";

type ActiveTab = "overview" | "feed" | "failed";

/**
 * Komponen root Operational Monitoring Dashboard bergaya minimalis Stripe Docs.
 * Memisahkan siklus muat metrik dari filter/pencarian tabel agar angka Overview stabil tanpa glitch.
 */
export function App() {
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [totalPages, setTotalPages] = useState(1);

  const [metrics, setMetrics] = useState<IncidentMetrics | null>(null);
  const [aiModels, setAiModels] = useState<AiModelsState | null>(null);
  const [switchingModel, setSwitchingModel] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedUrgency, setSelectedUrgency] = useState<IncidentUrgency | "ALL">("ALL");
  const [selectedCategory, setSelectedCategory] = useState<IncidentCategory | "ALL">("ALL");
  const [selectedSyncStatus, setSelectedSyncStatus] = useState<SyncFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [tableFetching, setTableFetching] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [highlightedIncidentId, setHighlightedIncidentId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchWrapperRef = useRef<HTMLDivElement>(null);

  // Debounce pencarian 250ms agar tidak memicu request di setiap karakter yang diketik
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    setSearchDropdownOpen(value.trim().length > 0);
    if (value.trim().length > 0 && activeTab === "overview") {
      setActiveTab("feed");
    }
  }

  function handleJumpToIncident(item: IncidentItem) {
    setSearchDropdownOpen(false);
    if (activeTab === "overview") {
      setActiveTab("feed");
    }
    setHighlightedIncidentId(item.id);
    window.requestAnimationFrame(() => {
      document.getElementById(`incident-row-${item.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    });
  }

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        searchWrapperRef.current &&
        !searchWrapperRef.current.contains(event.target as Node)
      ) {
        setSearchDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!highlightedIncidentId) return;
    const timer = window.setTimeout(() => {
      setHighlightedIncidentId(null);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [highlightedIncidentId]);

  const loadMetrics = useCallback(async () => {
    try {
      const [metricsData, modelsData] = await Promise.all([
        incidentApi.getMetrics(),
        incidentApi.getAiModels(),
      ]);
      setMetrics(metricsData);
      setAiModels(modelsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat metrik dari backend.");
    }
  }, []);

  const effectiveSyncFilter: SyncFilter =
    activeTab === "failed" ? "FAILED" : selectedSyncStatus;

  const loadIncidents = useCallback(async () => {
    setTableFetching(true);
    setError(null);
    try {
      const response = await incidentApi.listIncidents({
        urgency: selectedUrgency === "ALL" ? undefined : selectedUrgency,
        category: selectedCategory === "ALL" ? undefined : selectedCategory,
        syncStatus: effectiveSyncFilter === "ALL" ? undefined : effectiveSyncFilter,
        search: debouncedSearch || undefined,
        page,
        limit,
      });
      setIncidents(response.data);
      setTotalCount(response.total);
      setTotalPages(response.total_pages);
      if (response.page !== page) {
        setPage(response.page);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data insiden dari backend.");
    } finally {
      setTableFetching(false);
    }
  }, [selectedUrgency, selectedCategory, effectiveSyncFilter, debouncedSearch, page, limit]);

  // Metrik hanya dimuat saat mount awal (tidak dipicu ulang saat mengetik/memfilter)
  useEffect(() => {
    void loadMetrics();
  }, [loadMetrics]);

  // Daftar tabel dimuat ulang saat filter, pencarian debounced, atau halaman berubah
  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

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

  async function handleRefreshAll() {
    setRefreshingAll(true);
    await Promise.all([loadMetrics(), loadIncidents()]);
    setRefreshingAll(false);
  }

  function handleSelectUrgency(urgency: IncidentUrgency | "ALL") {
    setSelectedUrgency(urgency);
    setPage(1);
  }

  function handleSelectCategory(category: IncidentCategory | "ALL") {
    setSelectedCategory(category);
    setPage(1);
  }

  function handleSelectSyncStatus(status: SyncFilter) {
    setSelectedSyncStatus(status);
    if (activeTab === "failed" && status !== "FAILED") {
      setActiveTab("feed");
    }
    setPage(1);
  }

  function handleSelectTab(tab: ActiveTab) {
    setActiveTab(tab);
    setPage(1);
  }

  function handleResetFilters() {
    setSelectedUrgency("ALL");
    setSelectedCategory("ALL");
    setSelectedSyncStatus("ALL");
    setSearchQuery("");
    setDebouncedSearch("");
    if (activeTab === "failed") {
      setActiveTab("overview");
    }
    setPage(1);
  }

  async function handleOverrideCategory(id: string, category: IncidentCategory) {
    setBusyId(id);
    setError(null);
    try {
      await incidentApi.overrideCategory(id, category);
      setNotice(`Kategori berhasil diubah menjadi "${category}".`);
      await Promise.all([loadMetrics(), loadIncidents()]);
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
      await Promise.all([loadMetrics(), loadIncidents()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal melakukan retry sinkronisasi.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleModelChange(modelId: string) {
    const selected = aiModels?.availableModels.find((item) => item.id === modelId);
    if (!selected) return;

    setSwitchingModel(true);
    setError(null);
    try {
      const updated = await incidentApi.selectAiModel(selected.provider, selected.model);
      setAiModels((prev) =>
        prev
          ? {
              ...prev,
              provider: updated.provider,
              model: updated.model,
              hasApiKey: updated.hasApiKey,
            }
          : prev,
      );
      setNotice(
        updated.provider === "mock" || updated.hasApiKey
          ? `Model AI aktif: ${selected.label}`
          : `Model AI diubah ke ${selected.label} (API key belum diisi di .env, akan fallback ke mock).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah model AI.");
    } finally {
      setSwitchingModel(false);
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
    setPage(1);
    await Promise.all([loadMetrics(), loadIncidents()]);
  }

  const hasActiveFilters =
    selectedUrgency !== "ALL" ||
    selectedCategory !== "ALL" ||
    effectiveSyncFilter !== "ALL" ||
    searchQuery.trim().length > 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">triage</span>
          <span className="brand-sub">CONSOLE</span>
        </div>

        <div className="search-wrapper" ref={searchWrapperRef}>
          <label className="search-box" aria-label="Cari insiden">
            <Search size={15} strokeWidth={1.5} aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              placeholder="Cari message ID, nama, nomor HP, kategori, atau keluhan"
              value={searchQuery}
              onFocus={() => {
                if (searchQuery.trim().length > 0) {
                  setSearchDropdownOpen(true);
                }
              }}
              onChange={(e) => handleSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearchDropdownOpen(false);
                } else if (e.key === "Enter") {
                  setDebouncedSearch(searchQuery);
                  setPage(1);
                  setSearchDropdownOpen(false);
                  if (activeTab === "overview" && searchQuery.trim().length > 0) {
                    setActiveTab("feed");
                  }
                }
              }}
            />
            <span className="keycap">/</span>
          </label>

          {searchDropdownOpen && searchQuery.trim().length > 0 && (
            <div className="search-dropdown" role="listbox" aria-label="Hasil pencarian cepat">
              <div className="search-dropdown-header">
                <span>
                  {tableFetching || searchQuery !== debouncedSearch
                    ? "Mencari..."
                    : `${totalCount} hasil terfilter`}
                </span>
                <span>Klik untuk lompat ke data</span>
              </div>

              {incidents.length === 0 && !(tableFetching || searchQuery !== debouncedSearch) ? (
                <div className="search-dropdown-empty">Tidak ada data yang cocok.</div>
              ) : (
                <div className="search-dropdown-list">
                  {incidents.slice(0, 6).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={highlightedIncidentId === item.id}
                      className="search-dropdown-item"
                      onClick={() => handleJumpToIncident(item)}
                    >
                      <div className="search-dropdown-top">
                        <span className="msg-id">{item.message_id}</span>
                        <span className="search-dropdown-customer">{item.customer_name}</span>
                        <span className="badge badge-category">{item.category}</span>
                        <span className={`badge badge-${item.urgency.toLowerCase()}`}>
                          {item.urgency}
                        </span>
                      </div>
                      <div className="search-dropdown-summary">
                        {item.summary || item.message_text}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {totalCount > 6 && (
                <div className="search-dropdown-footer">
                  Menampilkan 6 dari {totalCount} hasil — lihat tabel di bawah
                </div>
              )}
            </div>
          )}
        </div>

        <div className="topbar-actions">
          <label className="model-selector" title="Pilih model AI aktif (default: DeepSeek)">
            <Cpu size={14} strokeWidth={1.5} aria-hidden="true" />
            <select
              aria-label="Pilih model AI"
              value={aiModels ? `${aiModels.provider}:${aiModels.model}` : "deepseek:deepseek-flash"}
              disabled={switchingModel || !aiModels}
              onChange={(e) => void handleModelChange(e.target.value)}
            >
              {(aiModels?.availableModels ?? [
                {
                  id: "deepseek:deepseek-flash",
                  provider: "deepseek",
                  model: "deepseek-flash",
                  label: "DeepSeek · deepseek-flash (Multimodal)",
                  multimodal: true,
                },
              ]).map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => void handleRefreshAll()}
            disabled={refreshingAll}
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
            onClick={() => handleSelectTab("overview")}
          >
            Overview
          </button>
          <button
            type="button"
            className={`subnav-tab ${activeTab === "feed" ? "active" : ""}`}
            onClick={() => handleSelectTab("feed")}
          >
            Incident feed
          </button>
          <button
            type="button"
            className={`subnav-tab ${activeTab === "failed" ? "active" : ""}`}
            onClick={() => handleSelectTab("failed")}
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
              onClick={() => handleSelectTab("overview")}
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
              onClick={() => handleSelectTab("failed")}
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
              onClick={() => handleSelectUrgency("ALL")}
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
                onClick={() => handleSelectUrgency(level)}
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
              onClick={() => handleSelectCategory("ALL")}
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
                onClick={() => handleSelectCategory(category)}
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
            <span>
              {activeTab === "failed"
                ? "Failed syncs"
                : activeTab === "feed"
                  ? "Incident feed"
                  : "Overview"}
            </span>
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

          {debouncedSearch.trim().length > 0 && (
            <div className="banner" role="status">
              <span>
                Menampilkan <strong>{totalCount}</strong> hasil pencarian untuk{" "}
                <strong>"{debouncedSearch.trim()}"</strong>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSearchQuery("");
                  setDebouncedSearch("");
                  setPage(1);
                }}
              >
                Hapus pencarian
              </button>
            </div>
          )}

          {activeTab === "overview" && <MetricsOverview metrics={metrics} loading={false} />}

          <IncidentTable
            incidents={incidents}
            totalCount={totalCount}
            page={page}
            limit={limit}
            totalPages={totalPages}
            isFetching={tableFetching}
            selectedUrgency={selectedUrgency}
            selectedCategory={selectedCategory}
            selectedSyncStatus={effectiveSyncFilter}
            hasActiveFilters={hasActiveFilters}
            onSelectUrgency={handleSelectUrgency}
            onSelectCategory={handleSelectCategory}
            onSelectSyncStatus={handleSelectSyncStatus}
            onResetFilters={handleResetFilters}
            onPageChange={setPage}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setPage(1);
            }}
            onOverrideCategory={handleOverrideCategory}
            onRetrySync={handleRetrySync}
            busyId={busyId}
            highlightedId={highlightedIncidentId}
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
