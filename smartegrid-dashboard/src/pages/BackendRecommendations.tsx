import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveReadingsState } from "../stream/useLiveReadings";
import { AIAnalysisControls } from "../components/AIAnalysisControls";
import { AnalyticsStatePanel } from "../components/AnalyticsStatePanel";
import { HourlyProfileChart } from "../components/HourlyProfileChart";
import { aiLoadShifting, aiResults, aiRecommendations } from "../analytics/ai";
import { filterRecommendations } from "../analytics/filters";
import { analysisModeLabel, humanizeLabel } from "../analytics/presentation";
import { DEFAULT_BACKEND_PREFERENCES, type BackendPreferences } from "../ux/backendPreferences";
import { useStored } from "../ux/storage";

const ALL = "all";

export function BackendRecommendations({ live }: { live: LiveReadingsState }) {
  const analysis = live.aiAnalysis;
  const requestedRef = useRef(false);
  const [meterId, setMeterId] = useState(ALL);
  const [category, setCategory] = useState(ALL);
  const [priority, setPriority] = useState(ALL);
  useEffect(() => {
    if (live.mode === "backend" && live.latestTimestamp && !requestedRef.current) {
      requestedRef.current = true;
      live.requestAIAnalysis("retrospective_batch", live.aiAnalysisDefaultHorizonHours);
    }
  }, [live.mode, live.latestTimestamp]);

  const retrospective = analysis.status === "available" && analysis.data.ai_analysis_mode === "retrospective_batch";
  const recommendations = useMemo(() => {
    if (!retrospective || analysis.status !== "available") return [];
    return aiRecommendations(analysis.data);
  }, [analysis, retrospective]);
  const scenarios = useMemo(() => {
    if (!retrospective || analysis.status !== "available") return [];
    return aiLoadShifting(analysis.data);
  }, [analysis, retrospective]);
  const meters = useMemo(() => analysis.status === "available" ? analysis.data.meter_ids : [], [analysis]);
  const categories = useMemo(() => [...new Set(recommendations.map(item => item.category))].sort(), [recommendations]);
  const priorities = useMemo(() => [...new Set(recommendations.map(item => item.priority))].sort(), [recommendations]);
  const filter = { meterId, category, priority };
  const visibleRecommendations = filterRecommendations(recommendations, filter);
  const visibleScenarios = (category === ALL && priority === ALL)
    ? scenarios.filter(scenario => meterId === ALL || scenario.meter_id === meterId)
    : [];
  const profileResults = useMemo(() => {
    if (!retrospective || analysis.status !== "available") return [];
    return aiResults(analysis.data).filter(result => meterId === ALL || result.meter_id === meterId);
  }, [analysis, meterId, retrospective]);

  return (
    <>
      <AIAnalysisControls
        defaultMode="retrospective_batch"
        defaultHorizonHours={live.aiAnalysisDefaultHorizonHours}
        state={analysis}
        onRun={live.requestAIAnalysis}
      />
      {analysis.status !== "available" && <AnalyticsStatePanel title="Recommendations" state={analysis} />}
      {analysis.status === "available" && !retrospective && (
        <section className="panel analytics-state">
          <h2>Recommendations</h2>
          <p className="notice">The completed result is {analysisModeLabel(analysis.data.ai_analysis_mode)}. Recommendations and load-shifting scenarios are only presented from retrospective batch analysis.</p>
        </section>
      )}
      {retrospective && analysis.status === "available" && (
        <>
          <section className="panel filter-panel" aria-label="Recommendation filters">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Retrospective AI</p>
                <h2>Filter recommendations</h2>
              </div>
              <span className="sub">The selected historical period remains the backend response scope.</span>
            </div>
            <div className="fields">
              <FilterSelect label="Meter" value={meterId} options={meters} onChange={setMeterId} />
              <FilterSelect label="Category" value={category} options={categories} onChange={setCategory} />
              <FilterSelect label="Priority" value={priority} options={priorities} onChange={setPriority} />
            </div>
            {(category !== ALL || priority !== ALL) && <p className="sub">Load-shifting scenarios are shown when category and priority are set to All.</p>}
          </section>
          <section className="panel">
            <h2>AI recommendations</h2>
            <p className="sub">
              Retrospective batch · hourly resolution · {analysis.data.start.slice(0, 19)} to {analysis.data.end.slice(0, 19)}
              {` · ${analysis.data.meter_ids.length} meter(s)`}
            </p>
            {analysis.data.results.some(result => result.ai_status === "incomplete_coverage") && (
              <p className="notice">Some meters have incomplete historical coverage. Recommendations apply only to returned complete hourly inputs.</p>
            )}
            {!visibleRecommendations.length && !visibleScenarios.length && (
              <p className="empty">The backend returned no retrospective recommendations or load-shifting scenarios for these filters.</p>
            )}
            {!!visibleRecommendations.length && (
              <ul className="list">
                {visibleRecommendations.map(recommendation => (
                  <li key={recommendation.recommendation_id} className="card">
                    <div>
                      <strong>{recommendation.meter_id} · {humanizeLabel(recommendation.category)} · {humanizeLabel(recommendation.priority)}</strong>
                      <p>{recommendation.message}</p>
                      {recommendation.potential_savings_kwh !== null && (
                        <p>Potential savings: {recommendation.potential_savings_kwh.toFixed(3)} kWh</p>
                      )}
                      {recommendation.peak_reduction_percentage !== null && (
                        <p>Potential peak reduction: {recommendation.peak_reduction_percentage.toFixed(2)}%</p>
                      )}
                    </div>
                    <TechnicalId value={recommendation.recommendation_id} label="Recommendation ID" />
                  </li>
                ))}
              </ul>
            )}
            {!!visibleScenarios.length && (
              <>
                <h3>Load-shifting scenarios</h3>
                <ul className="list">
                  {visibleScenarios.map(scenario => (
                    <li key={scenario.scenario_id} className="card">
                      <div>
                        <strong>{scenario.meter_id} · {scenario.from_hour}:00 → {scenario.to_hour}:00</strong>
                        <p>{scenario.recommendation}</p>
                        <p>Shift {scenario.shifted_kwh.toFixed(3)} kWh · peak reduction {scenario.reduction_percentage.toFixed(2)}%</p>
                      </div>
                      <TechnicalId value={scenario.scenario_id} label="Scenario ID" />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <section className="panel">
            <h2>Hourly energy profiles</h2>
            <p className="sub">Retrospective average hourly energy by meter. These profiles are not live causal predictions and are not instantaneous power.</p>
            <div className="profile-grid">
              {profileResults.map(result => (
                <article className="profile-card" key={result.result_id}>
                  <h3>{result.meter_id}</h3>
                  <HourlyProfileChart profiles={result.hourly_profile} />
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}

function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <label>{label}
      <select value={value} onChange={event => onChange(event.target.value)}>
        <option value={ALL}>All</option>
        {options.map(option => <option key={option} value={option}>{humanizeLabel(option)}</option>)}
      </select>
    </label>
  );
}

function TechnicalId({ value, label }: { value: string; label: string }) {
  const [preferences] = useStored<BackendPreferences>("backend-preferences", DEFAULT_BACKEND_PREFERENCES);
  return (
    <details className="technical-detail" open={preferences.technicalDetails}>
      <summary>{label}</summary>
      <code>{value}</code>
    </details>
  );
}
