import { useState } from "react";
import type { Alert, AlertState } from "../ux/alerts";

const FILTERS = ["all", "unread", "acknowledged", "resolved"] as const;

export function Alerts({ alerts, setState, clear }: {
  alerts: Alert[]; setState: (ids: string[], state: AlertState) => void; clear: () => void;
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [meter, setMeter] = useState("all");
  const meters = [...new Set(alerts.map(a => a.meter_id))].sort();
  const shown = alerts.filter(a => (filter === "all" || a.state === filter) && (meter === "all" || a.meter_id === meter));
  const unread = shown.filter(a => a.state === "unread").map(a => a.id);
  return (
    <section className="panel">
      <h2>Alerts</h2>
      <div className="toolbar">
        {FILTERS.map(f => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f} ({f === "all" ? alerts.length : alerts.filter(a => a.state === f).length})
          </button>
        ))}
        <select value={meter} onChange={e => setMeter(e.target.value)} aria-label="Filter by meter">
          <option value="all">All meters</option>
          {meters.map(m => <option key={m}>{m}</option>)}
        </select>
        <button disabled={!unread.length} onClick={() => setState(unread, "acknowledged")}>Acknowledge all shown</button>
        <button disabled={!alerts.length} onClick={clear}>Clear feed</button>
      </div>
      {!shown.length && <p className="empty">No alerts here yet. They appear as meter readings arrive; press Fast on the Live page to move through the week.</p>}
      <ul className="list" aria-live="polite">
        {shown.map(a => (
          <li key={a.id} className={`card ${a.severity} ${a.state}`}>
            <div>
              <strong>{a.meter_id} – {a.building_type}: {a.reasons.join(", ")}</strong>
              <p>{a.started.slice(0, 16)}{a.lastSeen !== a.started && ` to ${a.lastSeen.slice(0, 16)}`} · peak {(a.peakW / 1000).toFixed(2)} kW · {a.severity} priority · {a.state}</p>
            </div>
            <div className="actions">
              {a.state === "unread" && <button onClick={() => setState([a.id], "acknowledged")}>Acknowledge</button>}
              {a.state !== "resolved"
                ? <button onClick={() => setState([a.id], "resolved")}>Resolve</button>
                : <button onClick={() => setState([a.id], "acknowledged")}>Reopen</button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
