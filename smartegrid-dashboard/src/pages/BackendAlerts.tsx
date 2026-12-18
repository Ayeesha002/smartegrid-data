import { useMemo, useState } from "react";
import type { AnalysisAlert, AnalysisResponse, AIFinding, AIAlert, AIAnalysisMode } from "../types";
import type { AnalyticsViewState } from "../analytics/presentation";
import { analysisModeLabel, humanizeLabel } from "../analytics/presentation";
import { aiAlerts, aiFindings } from "../analytics/ai";
import { filterAlerts } from "../analytics/filters";
import { AnalyticsStatePanel } from "../components/AnalyticsStatePanel";
import { AIAnalysisControls } from "../components/AIAnalysisControls";
import { DEFAULT_BACKEND_PREFERENCES, type BackendPreferences } from "../ux/backendPreferences";
import { useStored } from "../ux/storage";

const ALL = "all";

export function BackendAlerts({
  analysis,
  aiAnalysis,
  defaultHorizonHours,
  requestAIAnalysis,
}: {
  analysis: AnalyticsViewState<AnalysisResponse>;
  aiAnalysis: AnalyticsViewState<AnalysisResponse>;
  defaultHorizonHours: number;
  requestAIAnalysis: (mode: AIAnalysisMode, horizonHours: number) => void;
}) {
  const [meterId, setMeterId] = useState(ALL);
  const [severity, setSeverity] = useState(ALL);
  const [alertType, setAlertType] = useState(ALL);
  const thresholdAlerts = useMemo(() => analysis.status === "available"
    ? [...new Map(analysis.data.results.flatMap(result => result.alerts).map(alert => [alert.alert_id, alert])).values()]
      .sort((left, right) => left.timestamp.localeCompare(right.timestamp))
    : [], [analysis]);
  const aiAlertsFound = useMemo(() => aiAnalysis.status === "available" ? aiAlerts(aiAnalysis.data) : [], [aiAnalysis]);
  const findings = useMemo(() => aiAnalysis.status === "available" ? aiFindings(aiAnalysis.data) : [], [aiAnalysis]);

  const meters = useMemo(() => [...new Set([
    ...thresholdAlerts.map(alert => alert.meter_id),
    ...aiAlertsFound.map(alert => alert.meter_id),
    ...findings.map(finding => finding.meter_id),
    ...(analysis.status === "available" ? analysis.data.meter_ids : []),
    ...(aiAnalysis.status === "available" ? aiAnalysis.data.meter_ids : []),
  ])].sort(), [analysis, aiAnalysis, thresholdAlerts, aiAlertsFound, findings]);
  const severities = useMemo(() => [...new Set([...thresholdAlerts, ...aiAlertsFound].map(alert => alert.severity))].sort(), [thresholdAlerts, aiAlertsFound]);
  const types = useMemo(() => [...new Set([
    ...thresholdAlerts.map(alert => alert.alert_type),
    ...aiAlertsFound.map(alert => alert.alert_type),
    ...findings.map(finding => finding.finding_type),
  ])].sort(), [thresholdAlerts, aiAlertsFound, findings]);
  const filter = { meterId, severity, alertType };
  const visibleThresholdAlerts = filterAlerts(thresholdAlerts, filter);
  const visibleAIAlerts = filterAlerts(aiAlertsFound, filter);
  const visibleFindings = findings.filter(finding => (
    (meterId === ALL || finding.meter_id === meterId)
    && (alertType === ALL || finding.finding_type === alertType)
    // Findings have no severity field in the backend contract. Selecting a
    // severity therefore intentionally limits the result to alert records.
    && severity === ALL
  ));

  return (
    <>
      <AIAnalysisControls
        defaultMode="live_causal"
        defaultHorizonHours={defaultHorizonHours}
        state={aiAnalysis}
        onRun={requestAIAnalysis}
      />
      <section className="panel filter-panel" aria-label="Alert filters">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Read-only view</p>
            <h2>Filter alert evidence</h2>
          </div>
          <span className="sub">Threshold alerts, AI alerts, and findings remain separate.</span>
        </div>
        <div className="fields">
          <FilterSelect label="Meter" value={meterId} options={meters} onChange={setMeterId} />
          <FilterSelect label="Severity (alerts)" value={severity} options={severities} onChange={setSeverity} />
          <FilterSelect label="Type" value={alertType} options={types} onChange={setAlertType} />
        </div>
        {severity !== ALL && <p className="sub">AI findings are not severity-labelled by the backend and are hidden while a severity filter is active.</p>}
      </section>
      <section className="panel">
        <h2>Business Logic threshold alerts</h2>
        <p className="sub">Read-only threshold outputs from the Business Logic analysis window. These are not AI findings or AI alerts.</p>
        {!visibleThresholdAlerts.length && <p className="empty">No Business Logic threshold alerts match the current filters.</p>}
        <AlertList alerts={visibleThresholdAlerts} />
      </section>
      {aiAnalysis.status !== "available" && (
        <AnalyticsStatePanel title="AI alerts and findings" state={aiAnalysis} />
      )}
      {aiAnalysis.status === "available" && (
        <section className="panel">
          <h2>AI alerts and findings</h2>
          <p className="sub">
            {analysisModeLabel(aiAnalysis.data.ai_analysis_mode)} · hourly resolution · {aiAnalysis.data.start.slice(0, 19)} to {aiAnalysis.data.end.slice(0, 19)}
          </p>
          {aiAnalysis.data.results.some(result => result.ai_status === "insufficient_history") && (
            <p className="notice">Some meters have insufficient history. Unanalysed observations are not counted as normal.</p>
          )}
          {!visibleAIAlerts.length && !visibleFindings.length && <p className="empty">No AI alerts or findings match the current filters.</p>}
          {!!visibleAIAlerts.length && (
            <>
              <h3>AI alerts</h3>
              <AIAlertList alerts={visibleAIAlerts} />
            </>
          )}
          {!!visibleFindings.length && (
            <>
              <h3>AI findings</h3>
              <FindingList findings={visibleFindings} />
            </>
          )}
        </section>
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

function AlertList({ alerts }: { alerts: AnalysisAlert[] }) {
  return (
    <ul className="list" aria-live="polite">
      {alerts.map(alert => (
        <li key={alert.alert_id} className={`card ${alert.severity}`}>
          <div>
            <strong>{alert.meter_id} · {humanizeLabel(alert.alert_type)} · {humanizeLabel(alert.severity)}</strong>
            <p>{alert.timestamp.slice(0, 19)} · {alert.message}</p>
            {alert.action && <p>Suggested action: {alert.action}</p>}
          </div>
          <TechnicalId value={alert.alert_id} label="Alert ID" />
        </li>
      ))}
    </ul>
  );
}

function AIAlertList({ alerts }: { alerts: AIAlert[] }) {
  return (
    <ul className="list" aria-live="polite">
      {alerts.map(alert => (
        <li key={alert.alert_id} className={`card ${alert.severity}`}>
          <div>
            <strong>{alert.meter_id} · {humanizeLabel(alert.alert_type)} · {humanizeLabel(alert.severity)}</strong>
            <p>{alert.timestamp.slice(0, 19)} · {alert.message}</p>
            {alert.action && <p>Suggested action: {alert.action}</p>}
          </div>
          <TechnicalId value={alert.alert_id} label="AI alert ID" />
        </li>
      ))}
    </ul>
  );
}

function FindingList({ findings }: { findings: AIFinding[] }) {
  return (
    <ul className="list" aria-live="polite">
      {findings.map(finding => (
        <li key={finding.finding_id} className="card">
          <div>
            <strong>{finding.meter_id} · {humanizeLabel(finding.finding_type)}</strong>
            <p>{finding.timestamp.slice(0, 19)} · {finding.energy_kwh.toFixed(3)} kWh observed hourly energy</p>
          </div>
          <TechnicalId value={finding.finding_id} label="Finding ID" />
        </li>
      ))}
    </ul>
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
