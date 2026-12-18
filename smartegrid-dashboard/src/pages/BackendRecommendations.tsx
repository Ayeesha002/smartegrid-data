import { useEffect, useMemo, useRef } from "react";
import type { LiveReadingsState } from "../stream/useLiveReadings";
import { AIAnalysisControls } from "../components/AIAnalysisControls";
import { AnalyticsStatePanel } from "../components/AnalyticsStatePanel";
import { aiLoadShifting, aiRecommendations } from "../analytics/ai";

export function BackendRecommendations({ live }: { live: LiveReadingsState }) {
  const analysis = live.aiAnalysis;
  const requestedRef = useRef(false);
  useEffect(() => {
    if (live.mode === "backend" && live.latestTimestamp && !requestedRef.current) {
      requestedRef.current = true;
      live.requestAIAnalysis("retrospective_batch", live.aiAnalysisDefaultHorizonHours);
    }
  }, [live.mode, live.latestTimestamp]);

  const recommendations = useMemo(() => {
    if (analysis.status !== "available") return [];
    return aiRecommendations(analysis.data);
  }, [analysis]);

  const scenarios = useMemo(() => {
    if (analysis.status !== "available") return [];
    return aiLoadShifting(analysis.data);
  }, [analysis]);

  return (
    <>
      <AIAnalysisControls
        defaultMode="retrospective_batch"
        defaultHorizonHours={live.aiAnalysisDefaultHorizonHours}
        state={analysis}
        onRun={live.requestAIAnalysis}
      />
      {analysis.status !== "available" && <AnalyticsStatePanel title="Recommendations" state={analysis} />}
      {analysis.status === "available" && (
        <section className="panel">
          <h2>AI recommendations</h2>
          <p className="sub">
            Retrospective batch · hourly resolution · {analysis.data.start.slice(0, 19)} to {analysis.data.end.slice(0, 19)}
            {` · ${analysis.data.meter_ids.length} meter(s)`}
          </p>
          {analysis.data.results.some(result => result.ai_status === "incomplete_coverage") && (
            <p className="notice">Some meters have incomplete historical coverage. Recommendations apply only to returned complete hourly inputs.</p>
          )}
          {!recommendations.length && !scenarios.length && (
            <p className="empty">The backend returned no retrospective recommendations or load-shifting scenarios.</p>
          )}
          {!!recommendations.length && (
            <ul className="list">
              {recommendations.map(recommendation => (
                <li key={recommendation.recommendation_id} className="card">
                  <div>
                    <strong>{recommendation.meter_id} · {recommendation.category} · {recommendation.priority}</strong>
                    <p>{recommendation.message}</p>
                    {recommendation.potential_savings_kwh !== null && (
                      <p>Potential savings: {recommendation.potential_savings_kwh.toFixed(3)} kWh</p>
                    )}
                    {recommendation.peak_reduction_percentage !== null && (
                      <p>Potential peak reduction: {recommendation.peak_reduction_percentage.toFixed(2)}%</p>
                    )}
                  </div>
                  <small>{recommendation.recommendation_id}</small>
                </li>
              ))}
            </ul>
          )}
          {!!scenarios.length && (
            <>
              <h3>Load-shifting scenarios</h3>
              <ul className="list">
                {scenarios.map(scenario => (
                  <li key={scenario.scenario_id} className="card">
                    <div>
                      <strong>{scenario.meter_id} · {scenario.from_hour}:00 → {scenario.to_hour}:00</strong>
                      <p>{scenario.recommendation}</p>
                      <p>
                        Shift {scenario.shifted_kwh.toFixed(3)} kWh · peak reduction {scenario.reduction_percentage.toFixed(2)}%
                      </p>
                    </div>
                    <small>{scenario.scenario_id}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}
