import type { AnalysisResponse, MeterAnalysisResult } from "../types";
import { humanizeLabel } from "../analytics/presentation";
import { AnalyticsMetric } from "./AnalyticsMetric";
import { AnalyticsStatePanel } from "./AnalyticsStatePanel";
import { MetricCard, MetricCardGrid } from "./MetricCard";

function statusLabel(status: MeterAnalysisResult["analysis_status"]): string {
  switch (status) {
    case "complete": return "Complete";
    case "incomplete": return "Incomplete coverage";
    case "insufficient_history": return "Insufficient history";
    case "empty": return "No observations";
  }
}

function contextLabel(status: MeterAnalysisResult["cost_status"]): string {
  return humanizeLabel(status);
}

export function BusinessAnalysisPanel({
  analysis,
  result,
}: {
  analysis: AnalysisResponse;
  result: MeterAnalysisResult;
}) {
  if (result.analysis_status === "empty") {
    return (
      <AnalyticsStatePanel
        title={`${result.meter_id} Business Logic`}
        state={{ status: "empty", detail: "No observations are available for this meter and analysis window." }}
      />
    );
  }

  if (result.analysis_status === "insufficient_history") {
    return (
      <AnalyticsStatePanel
        title={`${result.meter_id} Business Logic`}
        state={{
          status: "insufficient-history",
          availableObservations: result.source_reading_count,
          requiredObservations: Math.max(1, result.complete_window_count + result.incomplete_window_count),
          detail: "The selected history does not contain a complete analytical window.",
        }}
      />
    );
  }

  const coveragePercent = (result.source_coverage_ratio * 100).toFixed(1);
  return (
    <section className="panel analytics-results">
      <h2>{result.meter_id} — Business Logic</h2>
      <p className="legend">
        {statusLabel(result.analysis_status)} · {analysis.start.slice(0, 19)} to {analysis.end.slice(0, 19)}
        {" · "}{analysis.aggregation_interval_seconds}s aggregation · {result.source_reading_count} source readings
      </p>
      <p className={result.analysis_status === "incomplete" ? "notice" : "sub"}>
        Source coverage: {result.source_coverage_seconds}s ({coveragePercent}% of requested range); analyzed coverage: {result.analyzed_coverage_seconds}s.
        {result.incomplete_window_count > 0 && ` ${result.incomplete_window_count} incomplete window(s) were identified.`}
      </p>
      <MetricCardGrid className="analysis-metrics">
        <MetricCard scope={`Meter ${result.meter_id}`} label="Energy consumption" value={<AnalyticsMetric value={result.energy.total_energy_kwh} suffix=" kWh" />} detail="Sum of energy quantities in the selected window." tone="energy" />
        <MetricCard scope={`Meter ${result.meter_id}`} label="Solar generation" value={<AnalyticsMetric value={result.energy.solar_generation_kwh} suffix=" kWh" />} detail="Energy quantity, not power." tone="energy" />
        <MetricCard scope={`Meter ${result.meter_id}`} label="Grid import" value={<AnalyticsMetric value={result.energy.grid_import_kwh} suffix=" kWh" />} detail="Imported energy in this analysis window." tone="telemetry" />
        <MetricCard scope={`Meter ${result.meter_id}`} label="Grid export" value={<AnalyticsMetric value={result.energy.grid_export_kwh} suffix=" kWh" />} detail="Exported energy in this analysis window." tone="telemetry" />
        <MetricCard scope={`Meter ${result.meter_id}`} label="Cost" value={result.cost ? <AnalyticsMetric value={result.cost.net_cost_eur} suffix=" EUR" /> : "Unavailable"} detail={result.cost ? "Backend-provided tariff result." : `Unavailable: ${contextLabel(result.cost_status)}.`} tone="neutral" />
        <MetricCard scope={`Meter ${result.meter_id}`} label="Emissions" value={result.carbon ? <AnalyticsMetric value={result.carbon.carbon_emissions_kg_co2e} suffix=" kg CO₂e" /> : "Unavailable"} detail={result.carbon ? "Backend-provided carbon result." : `Unavailable: ${contextLabel(result.carbon_status)}.`} tone="neutral" />
        <MetricCard scope={`Meter ${result.meter_id}`} label="Threshold alerts" value={result.alerts.length} detail="Business Logic alerts only; AI findings are separate." tone={result.alerts.length ? "warning" : "neutral"} />
        <MetricCard scope={`Meter ${result.meter_id}`} label="Measurement interval" value={result.measurement_interval_seconds === null ? "Mixed / unavailable" : `${result.measurement_interval_seconds}s`} detail="Persisted source metadata; not inferred from timestamp spacing." tone="neutral" />
      </MetricCardGrid>
    </section>
  );
}
