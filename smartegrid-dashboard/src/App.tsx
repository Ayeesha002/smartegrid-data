import { useEffect, useMemo, useState } from "react";
import { useLiveReadings } from "./stream/useLiveReadings";
import { Dashboard } from "./pages/Dashboard";
import { Alerts } from "./pages/Alerts";
import { Settings } from "./pages/Settings";
import { Reports } from "./pages/Reports";
import { Recommendations } from "./pages/Recommendations";
import { BackendRecommendations } from "./pages/BackendRecommendations";
import { BackendSettings } from "./pages/BackendSettings";
import { BackendAlerts } from "./pages/BackendAlerts";
import { LiveSimulationPanel } from "./components/LiveSimulationPanel";
import { addBatch, type Alert, type AlertState } from "./ux/alerts";
import { DEFAULTS, price, type Settings as AppSettings } from "./ux/settings";
import { useStored } from "./ux/storage";

const PAGES = { overview: "Overview", alerts: "Alerts", reports: "Reports", recommendations: "Recommendations", settings: "Settings" };
type Page = keyof typeof PAGES;
const readPage = (): Page => {
  const hash = location.hash.slice(2);
  if (hash === "live") return "overview";
  return hash in PAGES ? (hash as Page) : "overview";
};

export default function App() {
  const live = useLiveReadings();
  const [page, setPage] = useState<Page>(readPage);
  const [settings, setSettings] = useStored<AppSettings>("settings", DEFAULTS);
  const [alerts, setAlerts] = useStored<Alert[]>("alerts", []);

  useEffect(() => {
    const onHash = () => setPage(readPage());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Deliberately keyed on new readings only, so a settings change does not rewrite past alerts.
  useEffect(() => {
    if (live.mode === "csv" && live.latest.length) {
      setAlerts(a => addBatch(a, live.latest, settings));
    }
  }, [live.latest, live.mode]);

  const priced = useMemo(() => live.mode === "csv" ? ({
    ...live,
    latest: live.latest.map(r => price(r, settings.tariffs)),
    history: Object.fromEntries(Object.entries(live.history).map(([id, rows]) => [id, rows.map(r => price(r, settings.tariffs))])),
  }) : live, [live, settings]);

  // Alerts are still persisted for CSV/demo mode, but backend alert endpoints
  // are not integrated yet, so demo counts must not appear in backend mode.
  const unread = live.mode === "csv" ? alerts.filter(a => a.state === "unread").length : 0;
  const setState = (ids: string[], state: AlertState) => setAlerts(list => list.map(a => (ids.includes(a.id) ? { ...a, state } : a)));

  const visiblePages = Object.keys(PAGES) as Page[];
  const apiStatus = live.health ? `Connected · v${live.health.version}` : "Checking";
  const telemetryStatus = live.mode === "backend"
    ? live.latestTelemetryTimestamp
      ? `Last live observation ${live.latestTelemetryTimestamp.slice(0, 19)}`
      : "Waiting for live telemetry"
    : live.latestTimestamp
      ? `Last source observation ${live.latestTimestamp.slice(0, 19)}`
      : "Waiting for source telemetry";
  const telemetryDot = live.mode === "backend"
    ? live.status === "connected"
      ? live.lastTelemetryReceivedAt === undefined ? "connecting" : "connected"
      : live.status
    : live.latestTimestamp ? "connected" : "connecting";

  return (
    <main>
      <header>
        <div>
          <h1>SmartEGrid</h1>
          <p className="sub">{live.mode === "csv" ? "CSV replay · 7-day simulated meter data" : "Private academic demonstration · persistent backend telemetry"}</p>
        </div>
        <div className="connection-summary" role="status" aria-label="System connection status">
          <span className="status-item"><span className={`status-dot ${live.health ? "connected" : "connecting"}`} aria-hidden="true" /><strong>API</strong> {apiStatus}</span>
          <span className="status-item"><span className={`status-dot ${live.status}`} aria-hidden="true" /><strong>WebSocket</strong> {live.status}</span>
          <span className="status-item"><span className={`status-dot ${telemetryDot}`} aria-hidden="true" /><strong>Telemetry</strong> {telemetryStatus}</span>
        </div>
      </header>
      <nav aria-label="Pages">
        {visiblePages.map(p => (
          <a key={p} href={`#/${p}`} aria-current={page === p ? "page" : undefined}>
            {PAGES[p]}{p === "alerts" && unread > 0 && <span className="badge" aria-label={`${unread} unread`}>{unread}</span>}
          </a>
        ))}
      </nav>
      {live.error && <p className="errors connection-error" role="alert">{live.error}</p>}
      {live.mode === "backend" && <LiveSimulationPanel live={live} />}
      {page === "overview" && <Dashboard {...priced} />}
      {page === "alerts" && (live.mode === "csv"
        ? <Alerts alerts={alerts} setState={setState} clear={() => setAlerts([])} />
        : <BackendAlerts
          analysis={live.analysis}
          aiAnalysis={live.aiAnalysis}
          defaultHorizonHours={live.historyHorizonHours}
          requestAIAnalysis={live.requestAIAnalysis}
        />)}
      {page === "reports" && <Reports settings={settings} live={live} />}
      {page === "recommendations" && (live.mode === "csv"
        ? <Recommendations settings={settings} />
        : <BackendRecommendations live={live} />)}
      {page === "settings" && (live.mode === "csv"
        ? <Settings settings={settings} save={setSettings} canEdit />
        : <BackendSettings live={live} />)}
    </main>
  );
}
