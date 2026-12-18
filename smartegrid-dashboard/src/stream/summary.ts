import type { EnergySummary, Reading } from "../types";
import { addSecondsNaive, apiTimestamp, compareTimestamps, exclusiveUpperBound } from "../utils/time";
import { DEFAULT_HISTORY_HORIZON_MS } from "./state";

export const SUMMARY_REFRESH_MS = 5_000;

export interface ObservedRange {
  start: string;
  latest: string;
  latestIntervalSeconds?: number | null;
}

export interface SummaryRequestRange {
  start: string;
  end: string;
}

export interface SummaryTimer {
  setInterval(callback: () => void, delayMs: number): unknown;
  clearInterval(handle: unknown): void;
}

const defaultTimer: SummaryTimer = {
  setInterval: (callback, delayMs) => globalThis.setInterval(callback, delayMs),
  clearInterval: handle => globalThis.clearInterval(handle as number),
};

export function extendObservedRange(
  current: ObservedRange | undefined,
  readings: Reading[],
  horizonMs?: number,
): ObservedRange | undefined {
  let next = current ? { ...current } : undefined;

  for (const reading of readings) {
    if (!next) {
      next = {
        start: reading.timestamp,
        latest: reading.timestamp,
        latestIntervalSeconds: reading.interval_seconds,
      };
      continue;
    }

    if (compareTimestamps(reading.timestamp, next.start) < 0) next.start = reading.timestamp;
    if (compareTimestamps(reading.timestamp, next.latest) > 0) {
      next.latest = reading.timestamp;
      next.latestIntervalSeconds = reading.interval_seconds;
    }
  }

  if (next && horizonMs !== undefined && horizonMs > 0 && Number.isFinite(horizonMs)) {
    // Calendar arithmetic is delegated to the timestamp helper so no
    // timezone is assigned to the source measurement.
    const physicalEnd = next.latestIntervalSeconds
      ? addSecondsNaive(next.latest, next.latestIntervalSeconds)
      : next.latest;
    const cutoff = addSecondsNaive(physicalEnd, -horizonMs / 1000);
    next.start = cutoff;
  }

  return next;
}

export function summaryRequestRange(observed: ObservedRange): SummaryRequestRange {
  const end = observed.latestIntervalSeconds
    ? addSecondsNaive(observed.latest, observed.latestIntervalSeconds)
    : exclusiveUpperBound(observed.latest);
  return {
    start: apiTimestamp(observed.start),
    // The common aggregate range ends at the physical end when known. Without
    // interval metadata this only includes the latest timestamp at precision.
    end: apiTimestamp(end),
  };
}

export function summaryRequestIsStale(
  observed: ObservedRange,
  requested: SummaryRequestRange,
): boolean {
  const current = summaryRequestRange(observed);
  return compareTimestamps(current.start, requested.start) !== 0
    || compareTimestamps(current.end, requested.end) !== 0;
}

export function backendSnapshotRequiresReset(
  current: ObservedRange | undefined,
  restReadings: Reading[],
): boolean {
  if (!current) return false;
  if (restReadings.length === 0) return true;

  const restRange = extendObservedRange(undefined, restReadings);
  return !!restRange && compareTimestamps(restRange.latest, current.latest) < 0;
}

type SummaryFetcher = (
  start: string,
  end: string,
  signal: AbortSignal,
) => Promise<EnergySummary>;

interface SummaryRequest {
  controller: AbortController;
  generation: number;
  range: SummaryRequestRange;
}

function isAbortLike(error: unknown): boolean {
  return (typeof DOMException !== "undefined" && error instanceof DOMException && error.name === "AbortError")
    || (error instanceof Error && error.name === "AbortError");
}

/**
 * Owns the five-second summary refresh lifecycle independently of chart state.
 * It only requests ranges derived from observed backend timestamps.
 */
export class SummaryRefreshCoordinator {
  private observed?: ObservedRange;
  private timerHandle?: unknown;
  private activeRequest?: SummaryRequest;
  private generation = 0;
  private stopped = false;

  constructor(
    private readonly fetchSummary: SummaryFetcher,
    private readonly onSummary: (summary: EnergySummary) => void,
    private readonly onError: (error: unknown) => void,
    private readonly timer: SummaryTimer = defaultTimer,
    private readonly horizonMs = DEFAULT_HISTORY_HORIZON_MS,
  ) {}

  observe(readings: Reading[]): void {
    if (this.stopped || readings.length === 0) return;
    this.observed = extendObservedRange(this.observed, readings, this.horizonMs);
  }

  getObservedRange(): ObservedRange | undefined {
    return this.observed ? { ...this.observed } : undefined;
  }

  start(): void {
    if (this.stopped || this.timerHandle !== undefined) return;
    this.timerHandle = this.timer.setInterval(() => {
      void this.refresh();
    }, SUMMARY_REFRESH_MS);
  }

  async refresh(): Promise<void> {
    if (this.stopped || this.activeRequest || !this.observed) return;

    const range = summaryRequestRange(this.observed);
    const request: SummaryRequest = {
      controller: new AbortController(),
      generation: this.generation,
      range,
    };
    this.activeRequest = request;

    try {
      const summary = await this.fetchSummary(range.start, range.end, request.controller.signal);
      const current = this.observed;
      if (
        this.stopped
        || request.controller.signal.aborted
        || request.generation !== this.generation
        || !current
        || summaryRequestIsStale(current, range)
      ) return;
      this.onSummary(summary);
    } catch (error) {
      if (
        !this.stopped
        && !request.controller.signal.aborted
        && request.generation === this.generation
        && !isAbortLike(error)
      ) {
        this.onError(error);
      }
    } finally {
      if (this.activeRequest === request) this.activeRequest = undefined;
    }
  }

  reset(): void {
    this.observed = undefined;
    this.generation += 1;
    this.activeRequest?.controller.abort();
    this.activeRequest = undefined;
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.generation += 1;
    if (this.timerHandle !== undefined) {
      this.timer.clearInterval(this.timerHandle);
      this.timerHandle = undefined;
    }
    this.activeRequest?.controller.abort();
    this.activeRequest = undefined;
  }
}
