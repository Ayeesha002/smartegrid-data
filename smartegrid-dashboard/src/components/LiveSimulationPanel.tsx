import { useEffect, useState } from "react";
import type { LiveReadingsState } from "../stream/useLiveReadings";
import { telemetryActivity } from "../stream/liveStatus";

const ACTIVITY_LABELS = {
  receiving: "Receiving telemetry",
  waiting: "Waiting for telemetry",
  idle: "No recent telemetry",
  unavailable: "WebSocket not connected",
} as const;

function receiptTime(timestamp: number | undefined): string {
  if (timestamp === undefined) return "Not observed yet";
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function LiveSimulationPanel({ live }: { live: LiveReadingsState }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const activity = telemetryActivity(live.status, live.lastTelemetryReceivedAt, now);
  const activityLabel = ACTIVITY_LABELS[activity];
  const meterTotal = live.meters.length || "unknown";

  return (
    <section className="panel" aria-label="Live simulation status">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Live simulation</p>
          <h2>Telemetry stream</h2>
          <p className="sub">Status is based on validated WebSocket events, not connectivity alone.</p>
        </div>
        <span className={`status-chip ${activity === "receiving" ? "telemetry" : "neutral"}`}>
          <span className={`status-dot ${activity === "receiving" ? "connected" : activity === "waiting" ? "connecting" : "paused"}`} aria-hidden="true" />
          {activityLabel}
        </span>
      </div>
      <dl className="metric-grid">
        <div>
          <dt>WebSocket</dt>
          <dd>{live.status}</dd>
        </div>
        <div>
          <dt>Live meters observed</dt>
          <dd>{live.telemetryMeterIds.length} / {meterTotal}</dd>
        </div>
        <div>
          <dt>Latest simulated timestamp</dt>
          <dd>{live.latestTelemetryTimestamp ?? "Waiting for live event"}</dd>
        </div>
        <div>
          <dt>Last receipt · browser time</dt>
          <dd>{receiptTime(live.lastTelemetryReceivedAt)}</dd>
        </div>
        <div>
          <dt>Replay progress</dt>
          <dd>Not exposed</dd>
        </div>
        <div>
          <dt>Configured speed</dt>
          <dd>Not exposed</dd>
        </div>
      </dl>
      <p className="sub">Source timestamps remain naive. Measurement duration and simulator publishing cadence are independent; the backend does not publish replay progress or configured speed.</p>
    </section>
  );
}
