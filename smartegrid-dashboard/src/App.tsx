import { useEffect, useMemo, useState } from "react";
import { useLiveReadings } from "./stream/useLiveReadings";
import { Dashboard } from "./pages/Dashboard";
import { Alerts } from "./pages/Alerts";
import { Settings } from "./pages/Settings";
import { Reports } from "./pages/Reports";
import { Recommendations } from "./pages/Recommendations";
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
  useEffect(() => { if (live.latest.length) setAlerts(a => addBatch(a, live.latest, settings)); }, [live.latest]);

  const priced = useMemo(() => ({
    ...live,
    latest: live.latest.map(r => price(r, settings.tariffs)),
    history: Object.fromEntries(Object.entries(live.history).map(([id, rows]) => [id, rows.map(r => price(r, settings.tariffs))])),
  }), [live, settings]);

  const unread = alerts.filter(a => a.state === "unread").length;
  const setState = (ids: string[], state: AlertState) => setAlerts(list => list.map(a => (ids.includes(a.id) ? { ...a, state } : a)));

  return (
    <main>
      <header>
        <div>
          <h1>SmartEGrid</h1>
          <p className="sub">Simulated from 7-day meter data</p>
        </div>
        <label>Viewing as{" "}
          <select value={role} onChange={e => setRole(e.target.value as Role)}>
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
      {page === "live" && <Dashboard {...priced} />}
      {page === "alerts" && <Alerts alerts={alerts} setState={setState} clear={() => setAlerts([])} />}
      {page === "reports" && <Reports settings={settings} />}
      {page === "recommendations" && <Recommendations settings={settings} />}
      {page === "settings" && <Settings settings={settings} save={setSettings} canEdit={role === "administrator"} />}
    </main>
  );
}
