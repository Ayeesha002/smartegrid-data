import { parseAnalysisResponse, parseBackendReading, parseReading, parseReadingsResponse } from "../src/api/validation";
import { analysisRequestBody, validateAnalysisRequest } from "../src/api/analysis";
import { reportFilename, reportRequestBody } from "../src/api/reports";
import { collectBoundedPages } from "../src/api/pagination";
import { analysisModeLabel, analyticsStateLabel, humanizeLabel } from "../src/analytics/presentation";
import { filterAlerts, filterRecommendations } from "../src/analytics/filters";
import { BusinessAnalysisCoordinator } from "../src/analytics/coordinator";
import { commonAnalysisWindow } from "../src/analytics/range";
import { aiAlerts, aiFindings, aiLoadShifting, aiRecommendations } from "../src/analytics/ai";
import { dataSourceMode } from "../src/stream/mode";
import { mergeTelemetryMeterIds, telemetryActivity } from "../src/stream/liveStatus";
import { parseTelemetryMessage } from "../src/stream/protocol";
import { reconnectDelay } from "../src/stream/reconnect";
import { mergeHistory, mergeLatest } from "../src/stream/state";
import { historicalWindowForLatest, physicalCoverageForWindow } from "../src/stream/history";
import {
  backendSnapshotRequiresReset,
  SUMMARY_REFRESH_MS,
  SummaryRefreshCoordinator,
  extendObservedRange,
  summaryRequestIsStale,
  summaryRequestRange,
} from "../src/stream/summary";
import { explicitMeasurementIntervals, inferMeasurementIntervalSeconds } from "../src/utils/interval";
import { addSecondsNaive, apiTimestamp, differenceNaiveMs, exclusiveUpperBound, isNaiveTimestamp } from "../src/utils/time";
import type { AnalysisRequest, AnalysisResponse, EnergySummary, Reading } from "../src/types";

const assert: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw new Error(message);
};

const reading = (meter_id: string, timestamp: string, power_w: number, extras: Partial<Reading> = {}): Reading => ({
  meter_id,
  timestamp,
  building_type: "Office",
  power_w,
  energy_kwh: power_w / 4000,
  solar_generation_kwh: 0,
  tariff_band: null,
  estimated_cost_eur: null,
  grid_emissions_kg_co2e: null,
  anomaly: null,
  anomaly_type: null,
  ...extras,
});

const base = reading("M001", "2026-01-01 10:00:00", 1000);
const backendBase = { ...base, interval_seconds: 900 };

const page = parseReadingsResponse({
  meter_id: "M001",
  start: null,
  end: null,
  count: 1,
  limit: 1000,
  offset: 0,
  data: [backendBase],
});
assert(page.data[0].estimated_cost_eur === null, "nullable analytical fields should be accepted");
assert(page.limit === 1000 && page.offset === 0, "pagination metadata should be preserved");

const rawFields = parseReading({
  ...base,
  building_id: "B001",
  voltage_v: 230,
  current_a: 1.5,
  power_factor: 0.92,
  occupancy: 1,
  temperature_c: 20,
  battery_soc_kwh: null,
  grid_import_kwh: 0.25,
  interval_seconds: 900,
});
assert(rawFields.building_id === "B001", "known optional telemetry fields should be preserved");
assert(rawFields.occupancy === 1 && rawFields.interval_seconds === 900, "interval telemetry metadata should be typed");
assert(parseReading(base).interval_seconds === undefined, "missing interval metadata must remain unknown");
let missingBackendIntervalRejected = false;
try {
  parseBackendReading(base);
} catch {
  missingBackendIntervalRejected = true;
}
assert(missingBackendIntervalRejected, "backend readings must expose interval_seconds");

const eventReadings = parseTelemetryMessage(JSON.stringify({
  type: "telemetry.updated",
  version: "1.0",
  data: [backendBase, { ...reading("M002", "2026-01-01 10:00:00", 1200), interval_seconds: 900 }],
}));
assert(eventReadings.length === 2, "telemetry envelope should expose all readings");
let flatArrayRejected = false;
try {
  parseTelemetryMessage(JSON.stringify([backendBase]));
} catch {
  flatArrayRejected = true;
}
assert(flatArrayRejected, "legacy flat WebSocket arrays should be rejected");

const initial = mergeLatest({}, [base, reading("M002", "2026-01-01 10:00:00", 2000)]);
const merged = mergeLatest(initial, [
  reading("M001", "2026-01-01 09:45:00", 50),
  reading("M001", "2026-01-01 10:00:00", 1000, { estimated_cost_eur: 0.25 }),
  reading("M002", "2026-01-01 10:15:00", 2200),
]);
assert(merged.M001.power_w === 1000, "older readings must not replace the latest meter value");
assert(merged.M001.estimated_cost_eur === 0.25, "equal-timestamp readings should enrich null analytics");
assert(merged.M002.power_w === 2200, "newer readings should replace one meter independently");

const history = mergeHistory({}, [
  reading("M001", "2026-01-01 10:15:00", 1200),
  reading("M001", "2026-01-01 09:45:00", 800),
  reading("M001", "2026-01-01T10:15:00", 1200, { anomaly: 1, anomaly_type: "spike" }),
], { horizonMs: 60 * 60 * 1000 });
assert(history.M001.length === 2, "history should deduplicate meter/timestamp pairs");
assert(history.M001[0].timestamp === "2026-01-01 09:45:00", "out-of-order history should be sorted");
assert(history.M001[1].anomaly === 1, "history merges equal-timestamp metadata");

const boundedHistory = mergeHistory({}, [
  reading("M001", "2026-01-01 22:45:00", 500),
  reading("M001", "2026-01-01 23:00:00", 600),
  reading("M001", "2026-01-02 00:00:00", 700),
  reading("M002", "2026-01-01 00:00:00", 800),
], { horizonMs: 60 * 60 * 1000 });
assert(
  boundedHistory.M001.length === 2
  && boundedHistory.M001[0].timestamp === "2026-01-01 23:00:00"
  && boundedHistory.M001[1].timestamp === "2026-01-02 00:00:00",
  "history retention should use elapsed timestamps rather than a reading count",
);
assert(boundedHistory.M002.length === 1, "history retention should be independent per meter");

const quarterHour = [
  { ...reading("M001", "2026-01-01 00:00:00", 100), interval_seconds: 900 },
  { ...reading("M001", "2026-01-01 00:15:00", 110), interval_seconds: 900 },
  { ...reading("M001", "2026-01-01 00:45:00", 120), interval_seconds: 900 },
];
const hourly = [
  { ...reading("M002", "2026-01-01 00:00:00", 100), interval_seconds: 3600 },
  { ...reading("M002", "2026-01-01 01:00:00", 110), interval_seconds: 3600 },
  { ...reading("M002", "2026-01-01 03:00:00", 120), interval_seconds: 3600 },
];
const irregular = [
  reading("M003", "2026-01-01 00:00:00", 100),
  reading("M003", "2026-01-01 00:17:00", 110),
];
assert(inferMeasurementIntervalSeconds(quarterHour) === 900, "explicit 15-minute observations should be recognized");
assert(inferMeasurementIntervalSeconds(hourly) === 3600, "explicit hourly observations should be recognized");
assert(inferMeasurementIntervalSeconds(irregular) === undefined, "irregular spacing must not receive a default interval");
assert(explicitMeasurementIntervals(quarterHour).join(",") === "900", "explicit interval metadata should be listed");
assert(inferMeasurementIntervalSeconds([
  { ...quarterHour[0], interval_seconds: 3600 },
  quarterHour[1],
]) === undefined, "mixed source intervals must not be reported as one interval");

assert(addSecondsNaive("2026-01-01 23:59:59", 1) === "2026-01-02T00:00:00", "naive timestamp arithmetic should preserve calendar fields");
assert(exclusiveUpperBound("2026-01-01 10:00:00") === "2026-01-01T10:00:01", "exclusive bounds should use timestamp precision");
assert(exclusiveUpperBound("2026-01-01 10:00:00.123456") === "2026-01-01T10:00:00.123457", "exclusive bounds should preserve microsecond precision");
assert(apiTimestamp("2026-01-01 10:00:00.123456") === "2026-01-01T10:00:00.123456", "API timestamps should preserve fractions");
assert(isNaiveTimestamp("2026-01-01 10:00:00.123456") && !isNaiveTimestamp("2026-01-01T10:00:00Z"), "historical timestamps must remain naive");
assert(differenceNaiveMs("2026-01-01 10:00:00", "2026-01-01 09:00:00") === 60 * 60 * 1000, "naive timestamp differences should be deterministic");
const queryWindow = historicalWindowForLatest(base, 24);
assert(queryWindow.start === "2025-12-31T10:00:00" && queryWindow.end === "2026-01-01T10:00:01", "history queries should be bounded to the visualization horizon");
const physicalWindow = historicalWindowForLatest(
  { ...reading("M001", "2026-01-01T23:45:00", 1000), interval_seconds: 900 },
  24,
);
assert(
  physicalWindow.start === "2026-01-01T00:00:00"
  && physicalWindow.end === "2026-01-02T00:00:00"
  && physicalWindow.physicalCoverageKnown,
  "known 15-minute observations should use their physical end for a 24-hour window",
);
const completeCoverage = physicalCoverageForWindow(
  quarterHour.slice(0, 2),
  { start: "2026-01-01T00:00:00", end: "2026-01-01T00:30:00" },
);
assert(completeCoverage.status === "complete" && completeCoverage.observedSeconds === 1800, "complete physical coverage should sum explicit durations");
const gapCoverage = physicalCoverageForWindow(
  [quarterHour[0], quarterHour[2]],
  { start: "2026-01-01T00:00:00", end: "2026-01-01T00:45:00" },
);
assert(gapCoverage.status === "incomplete", "gaps must not be represented as complete coverage");
const unknownCoverage = physicalCoverageForWindow(
  [base],
  { start: "2026-01-01T10:00:00", end: "2026-01-01T10:15:00" },
);
assert(unknownCoverage.status === "unknown" && unknownCoverage.ratio === null, "missing interval metadata must keep coverage unknown");

assert(analyticsStateLabel({ status: "loading" }) === "Loading analytical data…", "analytics loading state should be explicit");
assert(analyticsStateLabel({ status: "empty" }).includes("No observations"), "analytics empty state should be explicit");
assert(analyticsStateLabel({ status: "unavailable", reason: "tariff-context-unavailable", detail: "Tariff unavailable" }) === "Tariff unavailable", "analytics unavailable state should preserve its reason detail");
assert(analyticsStateLabel({ status: "insufficient-history", availableObservations: 2, requiredObservations: 4 }).includes("2/4"), "analytics insufficient-history state should preserve evidence");
assert(analyticsStateLabel({ status: "error", detail: "Analytics failed" }) === "Analytics failed", "analytics error state should preserve its detail");
assert(analyticsStateLabel({ status: "available", data: { value: 1 } }) === "Available", "analytics available state should be explicit");

const analysisPayload = {
  analysis_id: "analysis-1",
  analysis_mode: "business_logic",
  ai_analysis_mode: null,
  analysis_status: "partial",
  meter_ids: ["M001", "M002"],
  start: "2026-01-01T00:00:00.000000",
  end: "2026-01-01T01:00:00.000000",
  analysis_interval_seconds: 3600,
  aggregation_interval_seconds: 3600,
  incomplete_window_policy: "exclude",
  source_reading_count: 5,
  analyzed_reading_count: 4,
  results: [{
    result_id: "result-1",
    meter_id: "M001",
    analysis_status: "complete",
    source_reading_count: 4,
    analyzed_reading_count: 4,
    measurement_interval_seconds: 900,
    measurement_intervals_seconds: [900],
    source_coverage_seconds: 3600,
    source_coverage_ratio: 1,
    analyzed_coverage_seconds: 3600,
    window_count: 1,
    complete_window_count: 1,
    incomplete_window_count: 0,
    energy: {
      total_energy_kwh: 1,
      solar_generation_kwh: 0.1,
      grid_import_kwh: 0.9,
      grid_export_kwh: 0.05,
      battery_charge_kwh: 0,
      battery_discharge_kwh: 0,
      net_grid_energy_kwh: 0.85,
    },
    cost: null,
    cost_status: "unavailable_context",
    carbon: null,
    carbon_status: "unavailable_context",
    ai_status: "not_requested",
    ai_status_reason: null,
    ai_analysis: null,
    alerts: [{
      alert_id: "alert-1",
      meter_id: "M001",
      alert_source: "business_logic_threshold",
      alert_type: "threshold_power_w",
      severity: "high",
      timestamp: "2026-01-01T00:00:00.000000",
      message: "Power exceeded threshold",
      action: null,
    }],
  }],
};
const parsedAnalysis = parseAnalysisResponse(analysisPayload);
assert(parsedAnalysis.aggregation_interval_seconds === 3600, "analysis interval metadata should be parsed");
assert(parsedAnalysis.results[0].energy.grid_export_kwh === 0.05, "grid export should remain distinct from consumption");
assert(parsedAnalysis.results[0].cost === null && parsedAnalysis.results[0].cost_status === "unavailable_context", "missing cost context must remain unavailable");
assert(parsedAnalysis.results[0].alerts[0].alert_id === "alert-1", "threshold alert identity should be preserved");
assert(parsedAnalysis.ai_analysis_mode === null && parsedAnalysis.results[0].ai_status === "not_requested", "Business Logic-only responses should preserve the explicit no-AI state");
const requestBody = analysisRequestBody({
  meter_ids: ["M001"],
  start: "2026-01-01T00:00:00.123456",
  end: "2026-01-01T01:00:00.123456",
  aggregation_interval_seconds: 900,
  incomplete_window_policy: "include_partial",
});
assert(requestBody.analysis_mode === "business_logic", "analysis requests should default to the implemented mode");
const retrospectiveRequest = analysisRequestBody({
  ...requestBody,
  aggregation_interval_seconds: 3600,
  ai_analysis_mode: "retrospective_batch",
});
assert(
  retrospectiveRequest.ai_analysis_mode === "retrospective_batch"
  && retrospectiveRequest.aggregation_interval_seconds === 3600,
  "retrospective AI requests should carry the documented mode and hourly interval",
);
let nonHourlyAIRejected = false;
try {
  analysisRequestBody({ ...requestBody, ai_analysis_mode: "live_causal" });
} catch {
  nonHourlyAIRejected = true;
}
assert(nonHourlyAIRejected, "AI requests must reject non-hourly aggregation intervals");
const reportBody = reportRequestBody({
  meter_ids: ["M001"],
  start: "2026-01-01T00:00:00",
  end: "2026-01-02T00:00:00",
  format: "pdf",
});
assert(
  reportBody.meter_ids[0] === "M001"
  && reportBody.start === "2026-01-01T00:00:00"
  && reportBody.end === "2026-01-02T00:00:00"
  && reportBody.format === "pdf",
  "report requests should preserve the documented naive half-open payload",
);
assert(
  reportFilename('attachment; filename="smartegrid-report_20260101.pdf"', "fallback.pdf") === "smartegrid-report_20260101.pdf"
  && reportFilename("attachment; filename*=UTF-8''smartegrid%20report.csv", "fallback.csv") === "smartegrid report.csv",
  "report downloads should prefer the server-provided attachment filename",
);
let oversizedReportRejected = false;
try {
  reportRequestBody({ ...reportBody, meter_ids: Array.from({ length: 11 }, (_, index) => `M${String(index + 1).padStart(3, "0")}`) });
} catch {
  oversizedReportRejected = true;
}
assert(oversizedReportRejected, "report requests should enforce the ten-meter backend limit before download");
let awareAnalysisRejected = false;
try {
  validateAnalysisRequest({ ...requestBody, start: "2026-01-01T00:00:00Z" });
} catch {
  awareAnalysisRejected = true;
}
assert(awareAnalysisRejected, "analysis requests must reject timezone-aware historical timestamps");

const aiPayload = {
  ...analysisPayload,
  analysis_id: "analysis-ai",
  ai_analysis_mode: "retrospective_batch",
  results: [{
    ...analysisPayload.results[0],
    ai_status: "incomplete_coverage",
    ai_analysis: {
      result_id: "ai-result-1",
      meter_id: "M001",
      ai_analysis_mode: "retrospective_batch",
      source_interval_seconds: 900,
      analysis_interval_seconds: 3600,
      source_reading_count: 4,
      complete_window_count: 1,
      incomplete_window_count: 0,
      insufficient_history: false,
      summary: {
        total_readings: 1,
        total_energy_kwh: 1,
        total_anomalies: 1,
        total_spikes: 1,
        abnormal_spikes: 1,
        normal_peaks: 0,
        wastage_events: 1,
        wastage_hours: 1,
        potential_wasted_kwh: 0.2,
        wastage_percentage: 20,
        total_alerts: 1,
        total_recommendations: 1,
      },
      hourly_profile: [{
        profile_id: "profile-1",
        meter_id: "M001",
        hour: 8,
        average_kwh: 1,
        median_kwh: 1,
        observations: 3,
        classification: "PEAK",
      }],
      daily_trends: [{
        trend_id: "daily-1",
        meter_id: "M001",
        date: "2026-01-01",
        energy_kwh: 1,
      }],
      consumption_trends: [{
        trend_id: "trend-1",
        meter_id: "M001",
        timestamp: "2026-01-01T00:00:00.000000",
        energy_kwh: 1,
        occupied: true,
        baseline_kwh: null,
        anomaly: true,
        spike: true,
        abnormal_spike: true,
        wastage: true,
        findings: [{
          finding_id: "finding-1",
          meter_id: "M001",
          finding_type: "anomaly",
          timestamp: "2026-01-01T00:00:00.000000",
          energy_kwh: 1,
        }, {
          finding_id: "finding-2",
          meter_id: "M001",
          finding_type: "spike",
          timestamp: "2026-01-01T00:00:00.000000",
          energy_kwh: 1,
        }],
      }],
      load_shifting: {
        scenario_id: "scenario-1",
        meter_id: "M001",
        from_hour: 18,
        to_hour: 22,
        shifted_kwh: 2,
        original_peak: 5,
        new_peak: 3,
        peak_reduction: 2,
        reduction_percentage: 40,
        recommendation: "Shift flexible load to 22:00.",
      },
      recommendations: [{
        recommendation_id: "recommendation-1",
        meter_id: "M001",
        category: "Load shifting",
        priority: "HIGH",
        message: "Shift flexible load away from the peak hour.",
        potential_savings_kwh: 2,
        peak_reduction_percentage: 40,
      }],
      alerts: [{
        alert_id: "ai-alert-1",
        meter_id: "M001",
        alert_source: "ai_engine",
        ai_analysis_mode: "retrospective_batch",
        alert_type: "ai_unusual_consumption",
        severity: "high",
        timestamp: "2026-01-01T00:00:00.000000",
        message: "Unusual consumption detected.",
        action: null,
      }],
    },
  }],
};
const parsedAI = parseAnalysisResponse(aiPayload);
assert(parsedAI.ai_analysis_mode === "retrospective_batch", "retrospective AI response mode should be preserved");
assert(parsedAI.results[0].ai_analysis?.analysis_interval_seconds === 3600, "AI responses must remain explicitly hourly");
assert(parsedAI.results[0].ai_analysis?.summary.total_anomalies === 1, "AI anomaly counts should be parsed without combining threshold alerts");
assert(parsedAI.results[0].ai_analysis?.recommendations[0].potential_savings_kwh === 2, "backend recommendation savings should preserve documented kWh units");
assert(parsedAI.results[0].ai_analysis?.load_shifting?.scenario_id === "scenario-1", "load-shifting identity should be preserved");
assert(parsedAI.results[0].ai_analysis?.alerts[0].alert_source === "ai_engine", "AI alerts should remain distinct from threshold alerts");
assert(aiAlerts(parsedAI).length === 1 && aiFindings(parsedAI).length === 2, "AI alerts and findings should be independently deduplicated by stable identity");
assert(aiRecommendations(parsedAI).length === 1 && aiLoadShifting(parsedAI).length === 1, "AI recommendations and scenarios should be collected without browser recalculation");
assert(analysisModeLabel("retrospective_batch") === "Retrospective analysis", "retrospective AI mode should have a human-readable label");
assert(humanizeLabel("threshold_power_w") === "Threshold Power W", "backend alert labels should be readable without changing their identifiers");
assert(
  filterAlerts(aiAlerts(parsedAI), { meterId: "M001", severity: "high", alertType: "ai_unusual_consumption" }).length === 1
  && filterAlerts(parsedAnalysis.results[0].alerts, { meterId: "M001", severity: "medium", alertType: "all" }).length === 0,
  "alert filters should keep AI and threshold alert collections independently scoped",
);
assert(
  filterRecommendations(aiRecommendations(parsedAI), { meterId: "M001", category: "Load shifting", priority: "HIGH" }).length === 1
  && filterRecommendations(aiRecommendations(parsedAI), { meterId: "M002", category: "all", priority: "all" }).length === 0,
  "recommendation filters should preserve meter, category, and priority scope",
);

const causalPayload = {
  ...aiPayload,
  analysis_id: "analysis-causal",
  ai_analysis_mode: "live_causal",
  results: [{
    ...aiPayload.results[0],
    ai_status: "complete",
    ai_analysis: {
      ...aiPayload.results[0].ai_analysis,
      ai_analysis_mode: "live_causal",
      load_shifting: null,
      recommendations: [],
      alerts: [{
        ...aiPayload.results[0].ai_analysis.alerts[0],
        ai_analysis_mode: "live_causal",
      }],
    },
  }],
};
const parsedCausal = parseAnalysisResponse(causalPayload);
assert(parsedCausal.ai_analysis_mode === "live_causal", "causal AI response mode should be compatible with the shared response contract");
assert(parsedCausal.results[0].ai_analysis?.recommendations.length === 0 && parsedCausal.results[0].ai_analysis?.load_shifting === null, "causal AI responses must not expose retrospective recommendations");

const commonWindow = commonAnalysisWindow(
  [
    { ...reading("M001", "2026-01-01T10:00:00", 1000), interval_seconds: 900 },
    { ...reading("M002", "2026-01-01T10:00:00", 1200), interval_seconds: 900 },
  ],
  ["M001", "M002"],
  60 * 60 * 1000,
);
assert(
  commonWindow?.start === "2026-01-01T09:15:00"
  && commonWindow.end === "2026-01-01T10:15:00"
  && commonWindow.coverageStatus === "complete",
  "multi-meter analysis should use one common physical range",
);
const unsynchronizedWindow = commonAnalysisWindow(
  [{ ...reading("M001", "2026-01-01T10:00:00", 1000), interval_seconds: 900 }],
  ["M001", "M002"],
  60 * 60 * 1000,
);
assert(unsynchronizedWindow?.coverageStatus === "incomplete", "missing meter synchronization must remain incomplete");

async function runPaginationTests(): Promise<void> {
  const offsets: number[] = [];
  const complete = await collectBoundedPages(
    async (offset, limit) => {
      offsets.push(offset);
      return offset === 0 ? { data: [1, 2], limit, count: 2 } : { data: [3], limit, count: 1 };
    },
    { pageSize: 2, maxPages: 2 },
  );
  assert(complete.join(",") === "1,2,3" && offsets.join(",") === "0,2", "bounded pagination should follow documented offsets");

  let incompleteRejected = false;
  try {
    await collectBoundedPages(
      async (_offset, limit) => ({ data: [1, 2], limit }),
      { pageSize: 2, maxPages: 1 },
    );
  } catch (error) {
    incompleteRejected = error instanceof Error && error.message.includes("incomplete");
  }
  assert(incompleteRejected, "a safety-limit pagination cutoff must not be treated as complete");

  let countMismatchRejected = false;
  try {
    await collectBoundedPages(
      async (_offset, limit) => ({ data: [1], limit, count: 3 }),
      { pageSize: 2, maxPages: 2 },
    );
  } catch (error) {
    countMismatchRejected = error instanceof Error && error.message.includes("inconsistent response count");
  }
  assert(countMismatchRejected, "a short page with a larger response count must not be treated as complete");
}

assert(reconnectDelay(1) === 1000 && reconnectDelay(10) === 15000, "reconnect delay should be bounded backoff");
assert(
  dataSourceMode("csv") === "csv"
  && dataSourceMode("backend") === "backend"
  && dataSourceMode("ws") === "backend"
  && dataSourceMode(undefined) === "csv",
  "data source mode should support backend and ws aliases",
);
assert(
  telemetryActivity("connected", undefined, 1_000) === "waiting",
  "a connected WebSocket without an event must not be reported as active telemetry",
);
assert(
  telemetryActivity("connected", 1_000, 5_000) === "receiving"
  && telemetryActivity("connected", 1_000, 20_001) === "idle",
  "live telemetry activity should expire when no new event is received",
);
assert(
  telemetryActivity("reconnecting", 1_000, 1_001) === "idle"
  && telemetryActivity("connecting", undefined, 1_001) === "unavailable",
  "transport connectivity states must remain distinct from live reception",
);
assert(
  JSON.stringify(mergeTelemetryMeterIds(
    ["M002"],
    [backendBase, { ...backendBase, meter_id: "M001" }],
  )) === JSON.stringify(["M001", "M002"]),
  "live meter tracking should deduplicate and sort observed meter identities",
);

const summaryFor = (start: string, end: string): EnergySummary => ({
  meter_id: null,
  start,
  end,
  reading_count: 1,
  total_energy_kwh: 1,
  average_power_w: 1000,
  peak_power_w: 1000,
  total_solar_generation_kwh: 0,
  total_cost_eur: null,
  total_emissions_kg_co2e: null,
  anomaly_count: null,
});

class FakeTimer {
  callback?: () => void;
  delay?: number;
  clearCount = 0;

  setInterval(callback: () => void, delay: number): unknown {
    this.callback = callback;
    this.delay = delay;
    return "summary-timer";
  }

  clearInterval(): void {
    this.clearCount += 1;
  }

  fire(): void {
    this.callback?.();
  }
}

const analysisRequest: AnalysisRequest = {
  meter_ids: ["M001", "M002"],
  start: "2026-01-01T00:00:00.000000",
  end: "2026-01-01T01:00:00.000000",
  aggregation_interval_seconds: 3600,
  incomplete_window_policy: "exclude",
  analysis_mode: "business_logic",
};

async function runAnalysisCoordinatorTests(): Promise<void> {
  const timer = new FakeTimer();
  const requests: AnalysisRequest[] = [];
  const results: AnalysisResponse[] = [];
  const starts: AnalysisRequest[] = [];
  const errors: unknown[] = [];
  const coordinator = new BusinessAnalysisCoordinator(
    async request => {
      requests.push(request);
      return parsedAnalysis;
    },
    {
      onStart: request => starts.push(request),
      onResult: result => results.push(result),
      onError: error => errors.push(error),
    },
    timer,
  );
  coordinator.start();
  assert(timer.delay === 5000, "analysis refresh should use the five-second default cadence");
  coordinator.queue({ ...analysisRequest, aggregation_interval_seconds: 900 });
  coordinator.queue(analysisRequest);
  await coordinator.refresh();
  assert(requests.length === 1 && requests[0].aggregation_interval_seconds === 3600, "queued analysis requests should coalesce");
  assert(starts.length === 1 && results.length === 1 && errors.length === 0, "successful analysis should publish one typed result");
  coordinator.stop();
  assert(timer.clearCount === 1, "analysis timer should be cleared on stop");

  let firstResolve: ((response: AnalysisResponse) => void) | undefined;
  let callCount = 0;
  const staleResults: AnalysisResponse[] = [];
  const staleCoordinator = new BusinessAnalysisCoordinator(
    request => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise(resolve => { firstResolve = resolve; });
      }
      return Promise.resolve({ ...parsedAnalysis, analysis_id: "analysis-latest" });
    },
    { onStart: () => undefined, onResult: result => staleResults.push(result), onError: error => { throw error; } },
  );
  staleCoordinator.queue(analysisRequest);
  const first = staleCoordinator.refresh();
  await Promise.resolve();
  staleCoordinator.queue({ ...analysisRequest, aggregation_interval_seconds: 900 });
  firstResolve!(parsedAnalysis);
  await first;
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(callCount === 2 && staleResults.length === 1 && staleResults[0].analysis_id === "analysis-latest", "stale analysis responses must be discarded");
  staleCoordinator.stop();

  let aborted = false;
  let cancellationErrors = 0;
  const cancellationCoordinator = new BusinessAnalysisCoordinator(
    (_request, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => {
        aborted = true;
        const abortError = new Error("cancelled");
        abortError.name = "AbortError";
        reject(abortError);
      });
    }),
    { onStart: () => undefined, onResult: () => { throw new Error("cancelled analysis published a result"); }, onError: () => { cancellationErrors += 1; } },
  );
  cancellationCoordinator.queue(analysisRequest);
  const cancellation = cancellationCoordinator.refresh();
  cancellationCoordinator.stop();
  await cancellation;
  assert(aborted && cancellationErrors === 0, "cancelled analysis should not become a user-facing error");
}

async function runSummaryTests(): Promise<void> {
const summaryCalls: Array<{ start: string; end: string }> = [];
const summaries: EnergySummary[] = [];
const timer = new FakeTimer();
const coordinator = new SummaryRefreshCoordinator(
  async (start, end) => {
    summaryCalls.push({ start, end });
    return summaryFor(start, end);
  },
  summary => summaries.push(summary),
  error => { throw error; },
  timer,
);
coordinator.start();
assert(timer.delay === SUMMARY_REFRESH_MS, "summary refresh should use the five-second timer");
timer.fire();
assert(summaryCalls.length === 0, "an initially empty repository should not request a summary");

const firstObserved = reading("M001", "2026-01-01 00:00:00", 1000);
const finalObserved = reading("M009", "2026-01-07T23:45:00", 16992.53);
coordinator.observe([firstObserved]);
await coordinator.refresh();
assert(
  summaryCalls[0].start === "2025-12-31T00:00:00"
  && summaryCalls[0].end === "2026-01-01T00:00:01",
  "summary range should use a deterministic one-day timestamp window when interval metadata is missing",
);
coordinator.observe([finalObserved]);
await coordinator.refresh();
assert(
  summaryCalls[1].start === "2026-01-06T23:45:00"
  && summaryCalls[1].end === "2026-01-07T23:45:01"
  && summaries[1].end === summaryCalls[1].end,
  "summary refresh should retain the bounded observed range and include the final timestamp",
);
const physicalObserved = extendObservedRange(undefined, [{
  ...reading("M010", "2026-01-02T23:45:00", 1000),
  interval_seconds: 900,
}], 24 * 60 * 60 * 1000);
assert(
  physicalObserved && summaryRequestRange(physicalObserved).start === "2026-01-02T00:00:00"
  && summaryRequestRange(physicalObserved).end === "2026-01-03T00:00:00",
  "summary ranges should use the latest physical observation end when available",
);
coordinator.stop();
assert(timer.clearCount === 1, "summary timer should be cleared on stop");

const observed = extendObservedRange(undefined, [finalObserved]);
assert(backendSnapshotRequiresReset(observed, []), "an empty recovery snapshot should clear stale backend state");
assert(
  backendSnapshotRequiresReset(observed, [firstObserved])
  && !backendSnapshotRequiresReset(observed, [finalObserved]),
  "a recovery snapshot should reset only when it is older than the observed session",
);
const requested = summaryRequestRange(observed!);
assert(
  summaryRequestIsStale(
    extendObservedRange(observed, [reading("M002", "2026-01-08T00:00:00", 500)])!,
    requested,
  ),
  "a response must be discarded when a newer simulated timestamp arrives",
);

const staleCalls: string[] = [];
const staleSummaries: EnergySummary[] = [];
const staleResolvers: Array<(summary: EnergySummary) => void> = [];
const staleCoordinator = new SummaryRefreshCoordinator(
  (start, end) => {
    staleCalls.push(`${start}/${end}`);
    return new Promise(resolve => { staleResolvers.push(resolve); });
  },
  summary => staleSummaries.push(summary),
  error => { throw error; },
);
staleCoordinator.observe([firstObserved]);
const staleRequest = staleCoordinator.refresh();
staleCoordinator.observe([finalObserved]);
staleResolvers.shift()!(summaryFor("2026-01-01T00:00:00", "2026-01-01T00:15:00"));
await staleRequest;
assert(staleSummaries.length === 0, "stale summary responses must not update the dashboard");
const currentSummaryRequest = staleCoordinator.refresh();
staleResolvers.shift()!(summaryFor("2026-01-01T00:00:00", "2026-01-08T00:00:00"));
await currentSummaryRequest;
assert(staleCalls.length === 2, "a stale response should be followed by a request for the newer range");
staleCoordinator.stop();

let cancellationObserved = false;
let cancellationErrors = 0;
let cancellationCalls = 0;
const cancellationCoordinator = new SummaryRefreshCoordinator(
  (_start, _end, signal) => {
    cancellationCalls += 1;
    return new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => {
        cancellationObserved = true;
        const abortError = new Error("cancelled");
        abortError.name = "AbortError";
        reject(abortError);
      });
    });
  },
  () => { throw new Error("cancelled request published a summary"); },
  () => { cancellationErrors += 1; },
);
cancellationCoordinator.observe([firstObserved]);
const cancellationRequest = cancellationCoordinator.refresh();
void cancellationCoordinator.refresh();
assert(cancellationCalls === 1, "summary refreshes must not overlap");
cancellationCoordinator.stop();
await cancellationRequest;
assert(cancellationObserved && cancellationErrors === 0, "expected request cancellation must stay out of the error feed");
}

Promise.all([runAnalysisCoordinatorTests(), runSummaryTests(), runPaginationTests()]).then(
  () => console.log("SmartEGrid integration tests passed"),
  error => { throw error; },
);
