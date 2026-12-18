import { useEffect, useState } from "react";
import type { AIAnalysisMode, AnalysisResponse } from "../types";
import { analysisModeLabel, scopeLabel, type AnalyticsViewState } from "../analytics/presentation";
import { DEFAULT_BACKEND_PREFERENCES, type BackendPreferences } from "../ux/backendPreferences";
import { useStored } from "../ux/storage";

const HORIZONS = [24, 72, 168];

export function AIAnalysisControls({
  defaultMode,
  defaultHorizonHours,
  state,
  onRun,
}: {
  defaultMode: AIAnalysisMode;
  defaultHorizonHours: number;
  state: AnalyticsViewState<AnalysisResponse>;
  onRun: (mode: AIAnalysisMode, horizonHours: number) => void;
}) {
  const [mode, setMode] = useState<AIAnalysisMode>(defaultMode);
  const [preferences] = useStored<BackendPreferences>("backend-preferences", DEFAULT_BACKEND_PREFERENCES);
  const initialHorizon = HORIZONS.includes(preferences.aiHorizonHours)
    ? preferences.aiHorizonHours
    : HORIZONS.includes(defaultHorizonHours) ? defaultHorizonHours : 168;
  const [horizonHours, setHorizonHours] = useState(initialHorizon);
  const [lastCompleted, setLastCompleted] = useState<AnalysisResponse>();
  const loading = state.status === "loading";

  useEffect(() => {
    if (state.status === "available") setLastCompleted(state.data);
  }, [state]);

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
          {loading ? "Analysing…" : `Run ${analysisModeLabel(mode)}`}
        </button>
      </div>
      <div className="analysis-scope-grid">
        <div>
          <span className="metric-scope">Draft request</span>
          <strong>{analysisModeLabel(mode)}</strong>
          <span className="sub">{horizonHours} hours · all synchronized meters · 3600-second analysis</span>
        </div>
        <div>
          <span className="metric-scope">Last completed result</span>
          {lastCompleted ? (
            <>
              <strong>{analysisModeLabel(lastCompleted.ai_analysis_mode)}</strong>
              <span className="sub">
                {scopeLabel(lastCompleted.meter_ids)} · {lastCompleted.start.slice(0, 19)} to {lastCompleted.end.slice(0, 19)}
              </span>
            </>
          ) : (
            <span className="sub">No result has completed for this selection.</span>
          )}
        </div>
      </div>
      <p className="sub">AI resolution: 1 hour · source observations remain 15 or 60 minutes as declared by the backend. A retrospective result is not a live prediction.</p>
    </section>
  );
}
