import { useEffect, useMemo, useState } from "react";
import { useLiveReadings } from "./stream/useLiveReadings";
import { Dashboard } from "./pages/Dashboard";
import { Alerts } from "./pages/Alerts";
import { Settings } from "./pages/Settings";
import { Reports } from "./pages/Reports";
import { Recommendations } from "./pages/Recommendations";
import { AnalyticsStatePanel } from "./components/AnalyticsStatePanel";
import { addBatch, type Alert, type AlertState } from "./ux/alerts";
import { DEFAULTS, price, type Role, type Settings as AppSettings } from "./ux/settings";
import { useStored } from "./ux/storage";

const PAGES = { live: "Live", alerts: "Alerts", reports: "Reports", recommendations: "Recommendations", settings: "Settings" };
type Page = keyof typeof PAGES;
const readPage = (): Page => { const h = location.hash.slice(2); return h in PAGES ? (h as Page) : "live"; };

export default function App() {
  const live = useLiveReadings();
  const [page, setPage] = useState<Page>(readPage);
  const [settings, setSettings] = useStored<AppSettings>("settings", DEFAULTS);
  const [alerts, setAlerts] = useStored<Alert[]>("alerts", []);
  // Demo switch only: replace with the role from the login token (Stage 6).
  const [role, setRole] = useStored<Role>("role", "administrator");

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

  return (
    <main>
      <header>
        <div>
          <h1>SmartEGrid</h1>
          <p className="sub">{live.mode === "csv" ? "Simulated from 7-day meter data" : "Backend telemetry · Authentication pending"}</p>
        </div>
        <div className="source-status" role="status">
          <span>{live.mode === "backend" ? "Backend" : "CSV demo"}</span>
          <span className={`status-dot ${live.status}`} aria-hidden="true" />
          <span>{live.status}</span>
          {live.health && <span className="sub">API {live.health.version}</span>}
        </div>
        <label>{live.mode === "backend" ? "Role preview (demo only)" : "Viewing as"}{" "}
          <select value={role} disabled={live.mode === "backend"} onChange={e => setRole(e.target.value as Role)}>
            <option value="administrator">Administrator</option>
            <option value="facility_manager">Facility manager</option>
            <option value="residential">Residential</option>
          </select>
        </label>
      </header>
      <nav aria-label="Pages">
        {(Object.keys(PAGES) as Page[]).map(p => (
          <a key={p} href={`#/${p}`} aria-current={page === p ? "page" : undefined}>
            {PAGES[p]}{p === "alerts" && unread > 0 && <span className="badge" aria-label={`${unread} unread`}>{unread}</span>}
          </a>
        ))}
      </nav>
      {live.error && <p className="errors connection-error" role="alert">{live.error}</p>}
      {page === "live" && <Dashboard {...priced} />}
      {page === "alerts" && (live.mode === "csv"
        ? <Alerts alerts={alerts} setState={setState} clear={() => setAlerts([])} />
        : <AnalyticsStatePanel title="Alerts" state={{
          status: "unavailable",
          reason: "backend-contract-pending",
          detail: "The current backend contract does not expose an alert feed. Threshold alerts and AI anomalies will remain separate when analytical contracts are available.",
        }} />)}
      {page === "reports" && (live.mode === "csv"
        ? <Reports settings={settings} />
        : <AnalyticsStatePanel title="Reports" state={{
          status: "unavailable",
          reason: "backend-contract-pending",
          detail: "The current backend contract provides telemetry and summaries, but does not yet document report generation or download fields.",
        }} />)}
      {page === "recommendations" && (live.mode === "csv"
        ? <Recommendations settings={settings} />
        : <AnalyticsStatePanel title="Recommendations" state={{
          status: "unavailable",
          reason: "backend-contract-pending",
          detail: "The recommendations endpoint is not part of the current backend contract, so no browser-generated recommendations are shown for live backend data.",
        }} />)}
      {page === "settings" && (live.mode === "csv"
        ? <Settings settings={settings} save={setSettings} canEdit={role === "administrator"} />
        : <AnalyticsStatePanel title="Settings" state={{
          status: "unavailable",
          reason: "backend-contract-pending",
          detail: "Backend settings and authorization are not part of the current contract. CSV/demo settings remain available only in CSV mode.",
        }} />)}
    </main>
  );
}
