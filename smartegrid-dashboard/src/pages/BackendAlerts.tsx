import type { AnalysisAlert } from "../types";

export function BackendAlerts({ alerts }: { alerts: AnalysisAlert[] }) {
  const uniqueAlerts = [...new Map(alerts.map(alert => [alert.alert_id, alert])).values()]
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));

  return (
    <section className="panel">
      <h2>Business Logic threshold alerts</h2>
      <p className="sub">Read-only alerts from the backend analysis response. AI anomalies and alert lifecycle actions are not part of this contract.</p>
      {!uniqueAlerts.length && <p className="empty">No Business Logic threshold alerts for the selected analysis window.</p>}
      <ul className="list" aria-live="polite">
        {uniqueAlerts.map(alert => (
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
    </section>
  );
}
