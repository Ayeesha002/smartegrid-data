import type { Reading } from "../types";
import { explicitMeasurementIntervals } from "../utils/interval";
import {
  addSecondsNaive,
  apiTimestamp,
  compareTimestamps,
  differenceNaiveMs,
  exclusiveUpperBound,
} from "../utils/time";

export type CoverageStatus = "complete" | "incomplete" | "unknown";

export interface HistoricalWindow {
  meterId: string;
  start: string;
  end: string;
  intervalSeconds?: number;
  physicalCoverageKnown: boolean;
}

export interface PhysicalCoverage {
  status: CoverageStatus;
  observedSeconds: number;
  requestedSeconds: number;
  ratio: number | null;
  intervalSeconds: number | null;
  intervalsSeconds: number[];
  reason?: string;
}

function validInterval(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isInteger(value) && value > 0;
}

/**
 * Scope a meter history query to the configured physical horizon when the
 * latest source observation declares its duration. The query selects source
 * observations by their persisted start timestamp and never prorates rows.
 */
export function historicalWindowForLatest(reading: Reading, horizonHours: number): HistoricalWindow {
  if (!Number.isFinite(horizonHours) || horizonHours <= 0) {
    throw new Error("History horizon must be a positive number of hours");
  }

  if (validInterval(reading.interval_seconds)) {
    const physicalEnd = addSecondsNaive(reading.timestamp, reading.interval_seconds);
    return {
      meterId: reading.meter_id,
      start: addSecondsNaive(physicalEnd, -horizonHours * 60 * 60),
      end: apiTimestamp(physicalEnd),
      intervalSeconds: reading.interval_seconds,
      physicalCoverageKnown: true,
    };
  }

  return {
    meterId: reading.meter_id,
    start: addSecondsNaive(reading.timestamp, -horizonHours * 60 * 60),
    end: exclusiveUpperBound(reading.timestamp),
    physicalCoverageKnown: false,
  };
}

export function historicalWindowsForLatest(readings: Reading[], horizonHours: number): HistoricalWindow[] {
  return readings.map(reading => historicalWindowForLatest(reading, horizonHours));
}

/**
 * Calculate coverage only from explicit observation durations. Missing or
 * mixed intervals remain unknown; observations crossing a requested boundary
 * are not split or prorated.
 */
export function physicalCoverageForWindow(
  readings: Reading[],
  window: Pick<HistoricalWindow, "start" | "end">,
): PhysicalCoverage {
  const requestedSeconds = Math.max(0, differenceNaiveMs(window.end, window.start) / 1000);
  const intervals = explicitMeasurementIntervals(readings);
  const hasMissing = readings.some(reading => !validInterval(reading.interval_seconds));
  if (hasMissing || intervals.length !== 1) {
    return {
      status: "unknown",
      observedSeconds: readings.reduce(
        (total, reading) => total + (validInterval(reading.interval_seconds) ? reading.interval_seconds : 0),
        0,
      ),
      requestedSeconds,
      ratio: null,
      intervalSeconds: intervals.length === 1 ? intervals[0] : null,
      intervalsSeconds: intervals,
      reason: hasMissing ? "measurement interval metadata is missing" : "source intervals are mixed",
    };
  }

  const ordered = [...readings].sort((left, right) => compareTimestamps(left.timestamp, right.timestamp));
  let observedSeconds = 0;
  let complete = true;
  let reason: string | undefined;
  let previousEnd: string | undefined;

  for (const reading of ordered) {
    const start = reading.timestamp;
    const end = addSecondsNaive(start, intervals[0]);
    if (compareTimestamps(start, window.start) < 0 || compareTimestamps(end, window.end) > 0) {
      complete = false;
      reason ??= "an observation crosses the requested boundary";
      continue;
    }
    if (previousEnd) {
      const spacing = differenceNaiveMs(start, previousEnd) / 1000;
      if (spacing > 0) {
        complete = false;
        reason ??= "observations contain a coverage gap";
      } else if (spacing < 0) {
        complete = false;
        reason ??= "observations overlap";
      }
    }
    previousEnd = end;
    observedSeconds += intervals[0];
  }

  if (observedSeconds !== requestedSeconds) {
    complete = false;
    reason ??= "observed duration does not cover the requested window";
  }

  return {
    status: complete ? "complete" : "incomplete",
    observedSeconds,
    requestedSeconds,
    ratio: requestedSeconds > 0 ? Math.min(1, observedSeconds / requestedSeconds) : 0,
    intervalSeconds: intervals[0],
    intervalsSeconds: intervals,
    reason,
  };
}

export function readingRange(readings: Reading[]): { start: string; end: string } | null {
  if (readings.length === 0) return null;

  const ordered = [...readings].sort((left, right) =>
    compareTimestamps(left.timestamp, right.timestamp),
  );
  const start = apiTimestamp(ordered[0].timestamp);
  const end = exclusiveUpperBound(ordered[ordered.length - 1].timestamp);
  return { start, end };
}
