import type { AnalysisAlert, AnalysisResponse, AIFinding, AIAlert, AIAnalysisMode } from "../types";
import type { AnalyticsViewState } from "../analytics/presentation";
import { aiAlerts, aiFindings } from "../analytics/ai";
import { AnalyticsStatePanel } from "../components/AnalyticsStatePanel";
import { AIAnalysisControls } from "../components/AIAnalysisControls";

function modeLabel(mode: AIAnalysisMode): string {
  return mode === "retrospective_batch" ? "Retrospective batch" : "Live causal";
}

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
  const thresholdAlerts = analysis.status === "available"
    ? [...new Map(analysis.data.results.flatMap(result => result.alerts).map(alert => [alert.alert_id, alert])).values()]
      .sort((left, right) => left.timestamp.localeCompare(right.timestamp))
    : [];
  const aiAlertsFound = aiAnalysis.status === "available" ? aiAlerts(aiAnalysis.data) : [];
  const findings = aiAnalysis.status === "available" ? aiFindings(aiAnalysis.data) : [];

  return (
    <>
      <AIAnalysisControls
        defaultMode="live_causal"
        defaultHorizonHours={defaultHorizonHours}
        state={aiAnalysis}
        onRun={requestAIAnalysis}
      />
      <section className="panel">
        <h2>Business Logic threshold alerts</h2>
        <p className="sub">Read-only threshold outputs from the selected Business Logic analysis window. They are separate from AI findings and AI alerts.</p>
        {!thresholdAlerts.length && <p className="empty">No Business Logic threshold alerts for the selected window.</p>}
        <AlertList alerts={thresholdAlerts} />
      </section>
      {aiAnalysis.status !== "available" && (
        <AnalyticsStatePanel title="AI alerts and findings" state={aiAnalysis} />
      )}
      {aiAnalysis.status === "available" && (
        <section className="panel">
          <h2>AI alerts and findings</h2>
          <p className="sub">
            {modeLabel(aiAnalysis.data.ai_analysis_mode ?? "live_causal")} · hourly resolution · {aiAnalysis.data.start.slice(0, 19)} to {aiAnalysis.data.end.slice(0, 19)}
          </p>
          {aiAnalysis.data.results.some(result => result.ai_status === "insufficient_history") && (
            <p className="notice">Some meters have insufficient history. Unanalysed observations are not counted as normal.</p>
          )}
          {!aiAlertsFound.length && !findings.length && <p className="empty">No AI alerts or findings were returned for this analysis.</p>}
          {!!aiAlertsFound.length && (
            <>
              <h3>AI alerts</h3>
              <AIAlertList alerts={aiAlertsFound} />
            </>
          )}
          {!!findings.length && (
            <>
              <h3>AI findings</h3>
              <FindingList findings={findings} />
            </>
          )}
        </section>
      )}
    </>
  );
}

function AlertList({ alerts }: { alerts: AnalysisAlert[] }) {
  return (
    <ul className="list" aria-live="polite">
      {alerts.map(alert => (
        <li key={alert.alert_id} className={`card ${alert.severity}`}>
          <div>
            <strong>{alert.meter_id} · {alert.alert_type} · {alert.severity}</strong>
            <p>{alert.timestamp.slice(0, 19)} · {alert.message}</p>
            {alert.action && <p>Suggested action: {alert.action}</p>}
          </div>
          <small>{alert.alert_id}</small>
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
            <strong>{alert.meter_id} · {alert.alert_type} · {alert.severity}</strong>
            <p>{alert.timestamp.slice(0, 19)} · {alert.message}</p>
            {alert.action && <p>Suggested action: {alert.action}</p>}
          </div>
          <small>{alert.alert_id}</small>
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
            <strong>{finding.meter_id} · {finding.finding_type}</strong>
            <p>{finding.timestamp.slice(0, 19)} · {finding.energy_kwh.toFixed(3)} kWh observed hourly energy</p>
          </div>
          <small>{finding.finding_id}</small>
        </li>
      ))}
    </ul>
  );
}
