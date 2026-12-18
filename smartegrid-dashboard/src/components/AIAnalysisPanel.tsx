import type { AIAnalysis, AnalysisResponse, MeterAnalysisResult } from "../types";
import { aiFindings } from "../analytics/ai";
import { analysisModeLabel, humanizeLabel } from "../analytics/presentation";
import { AnalyticsMetric } from "./AnalyticsMetric";
import { AnalyticsStatePanel } from "./AnalyticsStatePanel";
import { HourlyProfileChart } from "./HourlyProfileChart";
import { DEFAULT_BACKEND_PREFERENCES, type BackendPreferences } from "../ux/backendPreferences";
import { useStored } from "../ux/storage";

function aiStatePanel(result: MeterAnalysisResult): JSX.Element | null {
  if (result.ai_status === "not_requested") return null;
  if (result.ai_status === "empty") {
    return (
      <AnalyticsStatePanel
        title={`${result.meter_id} AI Engine`}
        state={{ status: "empty", detail: "No observations are available for this AI period." }}
      />
    );
  }
  if (result.ai_status === "insufficient_history") {
    return (
      <AnalyticsStatePanel
        title={`${result.meter_id} AI Engine`}
        state={{
          status: "insufficient-history",
          availableObservations: result.ai_analysis?.complete_window_count ?? result.analyzed_reading_count,
          requiredObservations: 3,
          detail: "The AI Engine does not have enough same-hour history to classify these observations. They are not marked normal.",
        }}
      />
    );
  }
  if (result.ai_status === "unavailable_context") {
    return (
      <AnalyticsStatePanel
        title={`${result.meter_id} AI Engine`}
        state={{
          status: "unavailable",
          reason: "not-configured",
          detail: result.ai_status_reason
            ? `AI analysis is unavailable (${result.ai_status_reason}).`
            : "AI analysis is unavailable for this telemetry context.",
        }}
      />
    );
  }
  return null;
}

export function AIAnalysisPanel({
  analysis,
  result,
}: {
  analysis: AnalysisResponse;
  result: MeterAnalysisResult;
}) {
  const [preferences] = useStored<BackendPreferences>("backend-preferences", DEFAULT_BACKEND_PREFERENCES);
  const statePanel = aiStatePanel(result);
  if (statePanel) return statePanel;
  const ai = result.ai_analysis;
  if (!ai) return null;

  const findings = aiFindings({ ...analysis, results: [{ ...result, ai_analysis: ai }] });
  const withoutBaseline = ai.consumption_trends.filter(trend => trend.baseline_kwh === null).length;
  const coverageLabel = result.ai_status === "incomplete_coverage"
    ? "Incomplete requested-range coverage; only complete hourly inputs are shown."
    : "Complete hourly AI inputs for the selected period.";

  return (
    <section className="panel analytics-results ai-results">
      <h2>{result.meter_id} — AI Engine</h2>
      <p className="legend">
        {analysisModeLabel(ai.ai_analysis_mode)} · hourly resolution · {analysis.start.slice(0, 19)} to {analysis.end.slice(0, 19)}
        {` · ${ai.complete_window_count} complete windows · ${result.meter_id}`}
      </p>
      <p className={result.ai_status === "incomplete_coverage" ? "notice" : "sub"}>
        {coverageLabel} Source interval: {ai.source_interval_seconds}s. AI results are separate from Business Logic threshold alerts.
      </p>
      {withoutBaseline > 0 && (
        <p className="notice">{withoutBaseline} hourly observation(s) had insufficient prior baseline evidence and are not classified as normal.</p>
      )}
      <dl className="metric-grid">
        <div><dt>Analysed energy</dt><dd><AnalyticsMetric value={ai.summary.total_energy_kwh} suffix=" kWh" /></dd></div>
        <div><dt>AI anomalies</dt><dd>{ai.summary.total_anomalies}</dd></div>
        <div><dt>AI spikes</dt><dd>{ai.summary.total_spikes}</dd></div>
        <div><dt>Abnormal spikes</dt><dd>{ai.summary.abnormal_spikes}</dd></div>
        <div><dt>Wastage hours</dt><dd>{ai.summary.wastage_hours}</dd></div>
        <div><dt>Potential wasted energy</dt><dd><AnalyticsMetric value={ai.summary.potential_wasted_kwh} suffix=" kWh" /></dd></div>
        <div><dt>AI alerts</dt><dd>{ai.summary.total_alerts}</dd></div>
        <div><dt>Recommendations</dt><dd>{ai.summary.total_recommendations}</dd></div>
        <div><dt>Without baseline</dt><dd>{withoutBaseline}</dd></div>
      </dl>

      <div className="analysis-subsection">
        <h3>Hourly profile</h3>
        {ai.ai_analysis_mode === "retrospective_batch"
          ? <HourlyProfileChart profiles={ai.hourly_profile} />
          : <p className="notice">Not evaluated in live causal mode. Retrospective profiles must not be presented as real-time predictions.</p>}
      </div>

      <h3>AI findings</h3>
      {!findings.length && <p className="empty">No AI findings were returned for the analysed hourly observations. This does not imply that unavailable observations are normal.</p>}
      {!!findings.length && (
        <ul className="list" aria-live="polite">
          {findings.slice(0, 24).map(finding => (
            <li key={finding.finding_id} className="card">
              <div>
                <strong>{humanizeLabel(finding.finding_type)} · {finding.timestamp.slice(0, 19)} · {finding.energy_kwh.toFixed(3)} kWh</strong>
                <p>Meter {finding.meter_id} · hourly AI evidence</p>
              </div>
              <details className="technical-detail">
                <summary>Evidence ID</summary>
                <code>{finding.finding_id}</code>
              </details>
            </li>
          ))}
        </ul>
      )}
      {findings.length > 24 && <p className="sub">Showing 24 of {findings.length} findings. Use the Alerts page for the complete filtered finding list.</p>}
      <details className="technical-detail result-identity" open={preferences.technicalDetails}>
        <summary>Technical result details</summary>
        <p>Result identity: <code>{ai.result_id}</code></p>
        <p>AI status: <code>{result.ai_status}</code> · source readings: {ai.source_reading_count} · source interval: {ai.source_interval_seconds}s</p>
      </details>
    </section>
  );
}
