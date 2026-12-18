import { parseReading, parseReadingsResponse } from "../src/api/validation";
import { collectBoundedPages } from "../src/api/pagination";
import { analyticsStateLabel } from "../src/analytics/presentation";
import { dataSourceMode } from "../src/stream/mode";
import { parseTelemetryMessage } from "../src/stream/protocol";
import { reconnectDelay } from "../src/stream/reconnect";
import { mergeHistory, mergeLatest } from "../src/stream/state";
import { historicalWindowForLatest } from "../src/stream/history";
import {
  backendSnapshotRequiresReset,
  SUMMARY_REFRESH_MS,
  SummaryRefreshCoordinator,
  extendObservedRange,
  summaryRequestIsStale,
  summaryRequestRange,
} from "../src/stream/summary";
import { inferMeasurementIntervalSeconds } from "../src/utils/interval";
import { addSecondsNaive, differenceNaiveMs, exclusiveUpperBound } from "../src/utils/time";
import type { EnergySummary, Reading } from "../src/types";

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

const page = parseReadingsResponse({
  meter_id: "M001",
  start: null,
  end: null,
  count: 1,
  limit: 1000,
  offset: 0,
  data: [base],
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
  measurement_interval_seconds: 900,
});
assert(rawFields.building_id === "B001", "known optional telemetry fields should be preserved");
assert(rawFields.occupancy === 1 && rawFields.measurement_interval_seconds === 900, "optional telemetry metadata should be typed");
assert(parseReading(base).measurement_interval_seconds === undefined, "missing interval metadata must remain unknown");

const eventReadings = parseTelemetryMessage(JSON.stringify({
  type: "telemetry.updated",
  version: "1.0",
  data: [base, reading("M002", "2026-01-01 10:00:00", 1200)],
}));
assert(eventReadings.length === 2, "telemetry envelope should expose all readings");
let flatArrayRejected = false;
try {
  parseTelemetryMessage(JSON.stringify([base]));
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
  reading("M001", "2026-01-01 00:00:00", 100),
  reading("M001", "2026-01-01 00:15:00", 110),
  reading("M001", "2026-01-01 00:45:00", 120),
];
const hourly = [
  reading("M002", "2026-01-01 00:00:00", 100),
  reading("M002", "2026-01-01 01:00:00", 110),
  reading("M002", "2026-01-01 03:00:00", 120),
];
const irregular = [
  reading("M003", "2026-01-01 00:00:00", 100),
  reading("M003", "2026-01-01 00:17:00", 110),
];
assert(inferMeasurementIntervalSeconds(quarterHour) === 900, "regular 15-minute observations should be recognized");
assert(inferMeasurementIntervalSeconds(hourly) === 3600, "regular hourly observations with a gap should be recognized");
assert(inferMeasurementIntervalSeconds(irregular) === undefined, "irregular spacing must not receive a default interval");

assert(addSecondsNaive("2026-01-01 23:59:59", 1) === "2026-01-02T00:00:00", "naive timestamp arithmetic should preserve calendar fields");
assert(exclusiveUpperBound("2026-01-01 10:00:00") === "2026-01-01T10:00:01", "exclusive bounds should use timestamp precision");
assert(differenceNaiveMs("2026-01-01 10:00:00", "2026-01-01 09:00:00") === 60 * 60 * 1000, "naive timestamp differences should be deterministic");
const queryWindow = historicalWindowForLatest(base, 24);
assert(queryWindow.start === "2025-12-31T10:00:00" && queryWindow.end === "2026-01-01T10:00:01", "history queries should be bounded to the visualization horizon");

assert(analyticsStateLabel({ status: "loading" }) === "Loading analytical data…", "analytics loading state should be explicit");
assert(analyticsStateLabel({ status: "empty" }).includes("No observations"), "analytics empty state should be explicit");
assert(analyticsStateLabel({ status: "unavailable", reason: "tariff-context-unavailable", detail: "Tariff unavailable" }) === "Tariff unavailable", "analytics unavailable state should preserve its reason detail");
assert(analyticsStateLabel({ status: "insufficient-history", availableObservations: 2, requiredObservations: 4 }).includes("2/4"), "analytics insufficient-history state should preserve evidence");
assert(analyticsStateLabel({ status: "error", detail: "Analytics failed" }) === "Analytics failed", "analytics error state should preserve its detail");
assert(analyticsStateLabel({ status: "available", data: { value: 1 } }) === "Available", "analytics available state should be explicit");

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
  summaryCalls[0].start === "2026-01-01T00:00:00"
  && summaryCalls[0].end === "2026-01-01T00:00:01",
  "summary range should include the exact latest timestamp at API precision",
);
coordinator.observe([finalObserved]);
await coordinator.refresh();
assert(
  summaryCalls[1].start === "2026-01-06T23:45:00"
  && summaryCalls[1].end === "2026-01-07T23:45:01"
  && summaries[1].end === summaryCalls[1].end,
  "summary refresh should retain the bounded observed range and include the final timestamp",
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

Promise.all([runSummaryTests(), runPaginationTests()]).then(
  () => console.log("SmartEGrid integration tests passed"),
  error => { throw error; },
);
