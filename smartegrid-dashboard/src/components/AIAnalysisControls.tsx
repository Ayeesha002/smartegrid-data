import { useState } from "react";
import type { AIAnalysisMode } from "../types";
import type { AnalyticsViewState } from "../analytics/presentation";

const HORIZONS = [24, 72, 168];

function modeLabel(mode: AIAnalysisMode): string {
  return mode === "retrospective_batch" ? "Retrospective batch" : "Live causal";
}

export function AIAnalysisControls({
  defaultMode,
  defaultHorizonHours,
  state,
  onRun,
}: {
  defaultMode: AIAnalysisMode;
  defaultHorizonHours: number;
  state: AnalyticsViewState<unknown>;
  onRun: (mode: AIAnalysisMode, horizonHours: number) => void;
}) {
  const [mode, setMode] = useState<AIAnalysisMode>(defaultMode);
  const initialHorizon = HORIZONS.includes(defaultHorizonHours) ? defaultHorizonHours : 168;
  const [horizonHours, setHorizonHours] = useState(initialHorizon);
  const loading = state.status === "loading";

  return (
    <section className="panel ai-controls">
      <div>
        <h2>AI Engine analysis</h2>
        <p className="sub">Hourly analysis is on demand. The selected period is independent of the rolling chart horizon.</p>
      </div>
      <div className="toolbar">
        <label>
          Mode{" "}
          <select value={mode} onChange={event => setMode(event.target.value as AIAnalysisMode)} disabled={loading}>
            <option value="live_causal">Live causal</option>
            <option value="retrospective_batch">Retrospective batch</option>
          </select>
        </label>
        <label>
          Period{" "}
          <select value={horizonHours} onChange={event => setHorizonHours(Number(event.target.value))} disabled={loading}>
            {HORIZONS.map(hours => <option key={hours} value={hours}>{hours} hours</option>)}
          </select>
        </label>
        <button type="button" onClick={() => onRun(mode, horizonHours)} disabled={loading}>
          {loading ? "Analysing…" : `Run ${modeLabel(mode)}`}
        </button>
      </div>
      <p className="sub">AI resolution: 1 hour · source observations remain 15 or 60 minutes as declared by the backend.</p>
    </section>
  );
}
