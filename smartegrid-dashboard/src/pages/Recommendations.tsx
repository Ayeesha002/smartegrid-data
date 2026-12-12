import { useEffect, useMemo, useState } from "react";
import type { Reading } from "../types";
import { loadHistory } from "../ux/history";
import { recommend } from "../ux/recommend";
import type { Settings } from "../ux/settings";
import { useStored } from "../ux/storage";

type Status = "new" | "accepted" | "done" | "dismissed";

export function Recommendations({ settings }: { settings: Settings }) {
  const [history, setHistory] = useState<Reading[]>();
  const [status, setStatus] = useStored<Record<string, Status>>("recommendations", {});
  const [showDismissed, setShowDismissed] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { loadHistory().then(setHistory).catch(() => setError("Could not load the meter history.")); }, []);
  const all = useMemo(() => (history ? recommend(history, settings) : []), [history, settings]);
  if (!history) return <p className="loading">{error || "Loading history…"}</p>;

  const shown = all.filter(r => showDismissed || status[r.id] !== "dismissed");
  const set = (id: string, s: Status) => setStatus(m => ({ ...m, [id]: s }));
  return (
    <section className="panel">
      <h2>Recommendations</h2>
      <p className="sub">Estimated savings over the 7 days of sample data. The two kinds of saving can overlap.</p>
      <div className="toolbar">
        <label className="check"><input type="checkbox" checked={showDismissed} onChange={e => setShowDismissed(e.target.checked)} /> Show dismissed</label>
      </div>
      {!shown.length && <p className="empty">Nothing to suggest right now.</p>}
      <ul className="list">
        {shown.map(r => {
          const s = status[r.id] ?? "new";
          return (
            <li key={r.id} className={`card ${s === "done" || s === "dismissed" ? "resolved" : ""}`}>
              <div>
                <strong>{r.meter_id}: {r.title} · about €{r.savingEur.toFixed(2)}</strong>
                <p>{r.detail} Status: {s}.</p>
              </div>
              <div className="actions">
                {s === "new" && <><button onClick={() => set(r.id, "accepted")}>Accept</button><button onClick={() => set(r.id, "dismissed")}>Dismiss</button></>}
                {s === "accepted" && <button onClick={() => set(r.id, "done")}>Mark done</button>}
                {s !== "new" && <button onClick={() => set(r.id, "new")}>Undo</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
