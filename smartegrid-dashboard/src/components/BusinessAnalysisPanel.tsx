import type { AnalysisResponse, MeterAnalysisResult } from "../types";
import { AnalyticsMetric } from "./AnalyticsMetric";
import { AnalyticsStatePanel } from "./AnalyticsStatePanel";

function statusLabel(status: MeterAnalysisResult["analysis_status"]): string {
  switch (status) {
    case "complete": return "Complete";
    case "incomplete": return "Incomplete coverage";
    case "insufficient_history": return "Insufficient history";
    case "empty": return "No observations";
  }
}

function contextLabel(status: MeterAnalysisResult["cost_status"]): string {
  return status.replace(/_/g, " ");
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
      <dl className="metric-grid">
        <div><dt>Energy</dt><dd><AnalyticsMetric value={result.energy.total_energy_kwh} suffix=" kWh" /></dd></div>
        <div><dt>Solar generation</dt><dd><AnalyticsMetric value={result.energy.solar_generation_kwh} suffix=" kWh" /></dd></div>
        <div><dt>Grid import</dt><dd><AnalyticsMetric value={result.energy.grid_import_kwh} suffix=" kWh" /></dd></div>
        <div><dt>Grid export</dt><dd><AnalyticsMetric value={result.energy.grid_export_kwh} suffix=" kWh" /></dd></div>
        <div><dt>Cost</dt><dd>{result.cost ? <AnalyticsMetric value={result.cost.net_cost_eur} suffix=" EUR" /> : `Unavailable (${contextLabel(result.cost_status)})`}</dd></div>
        <div><dt>Carbon</dt><dd>{result.carbon ? <AnalyticsMetric value={result.carbon.carbon_emissions_kg_co2e} suffix=" kg CO₂e" /> : `Unavailable (${contextLabel(result.carbon_status)})`}</dd></div>
        <div><dt>Threshold alerts</dt><dd>{result.alerts.length}</dd></div>
        <div><dt>Measurement interval</dt><dd>{result.measurement_interval_seconds === null ? "Mixed / unavailable" : `${result.measurement_interval_seconds}s`}</dd></div>
      </dl>
    </section>
  );
}
