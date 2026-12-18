import { useStored } from "../ux/storage";
import type { LiveReadingsState } from "../stream/useLiveReadings";
import { DEFAULT_BACKEND_PREFERENCES, type BackendPreferences } from "../ux/backendPreferences";

const HORIZONS = [24, 72, 168];

export function BackendSettings({ live }: { live: LiveReadingsState }) {
  const [preferences, setPreferences] = useStored<BackendPreferences>("backend-preferences", DEFAULT_BACKEND_PREFERENCES);
  const update = (change: Partial<BackendPreferences>) => setPreferences(current => ({ ...current, ...change }));

  return (
    <div className="settings-layout">
      <section className="panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Local preferences</p>
            <h2>Dashboard defaults</h2>
          </div>
          <span className="status-chip neutral">Browser only</span>
        </div>
        <p className="sub">These preferences affect presentation defaults only. Backend request bounds and analytical semantics remain authoritative.</p>
        <div className="fields">
          <label>AI analysis horizon
            <select value={preferences.aiHorizonHours} onChange={event => update({ aiHorizonHours: Number(event.target.value) })}>
              {HORIZONS.map(hours => <option key={hours} value={hours}>{hours} hours</option>)}
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={preferences.technicalDetails} onChange={event => update({ technicalDetails: event.target.checked })} /> Show technical identifiers</label>
        </div>
        <p className="sub">The AI horizon is used by on-demand controls after reload. Chart history is {live.historyHorizonHours}h and follows the runtime `VITE_HISTORY_HORIZON_HOURS` setting.</p>
      </section>

      <section className="panel">
        <p className="eyebrow">System information</p>
        <h2>Backend connection</h2>
        <dl className="info-list">
          <div><dt>Data source</dt><dd>Persistent backend telemetry</dd></div>
          <div><dt>API status</dt><dd><StatusValue connected={Boolean(live.health)} value={live.health ? `Connected · v${live.health.version}` : "Checking"} /></dd></div>
          <div><dt>WebSocket status</dt><dd><StatusValue connected={live.status === "connected"} value={live.status} /></dd></div>
          <div><dt>Telemetry freshness</dt><dd>{live.latestTimestamp ? `Last source observation ${live.latestTimestamp.slice(0, 19)}` : "No source observation received"}</dd></div>
          <div><dt>Measurement resolution</dt><dd>Declared by telemetry payload; duration is not inferred from timestamp spacing.</dd></div>
          <div><dt>AI resolution</dt><dd>3600-second analytical windows</dd></div>
          <div><dt>Security</dt><dd>Private academic demonstration; authentication and authorization are not enabled.</dd></div>
        </dl>
      </section>
    </div>
  );
}

function StatusValue({ value, connected }: { value: string; connected: boolean }) {
  return <span className="inline-status"><span className={`status-dot ${connected ? "connected" : "connecting"}`} aria-hidden="true" />{value}</span>;
}
