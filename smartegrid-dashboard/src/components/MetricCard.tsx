import type { ReactNode } from "react";

export type MetricTone = "telemetry" | "energy" | "warning" | "critical" | "neutral";

export function MetricCard({
  label,
  value,
  detail,
  scope,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  scope?: string;
  tone?: MetricTone;
}) {
  return (
    <article className={`metric-card metric-card-${tone}`}>
      {scope && <p className="metric-scope">{scope}</p>}
      <p className="metric-label">{label}</p>
      <p className="metric-value">{value}</p>
      {detail && <p className="metric-detail">{detail}</p>}
    </article>
  );
}

export function MetricCardGrid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`metric-card-grid ${className}`.trim()}>{children}</div>;
}
