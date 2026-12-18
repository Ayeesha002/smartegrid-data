import type { Reading } from "../types";
import { addSecondsNaive, exclusiveUpperBound } from "../utils/time";

export interface HistoricalWindow {
  meterId: string;
  start: string;
  end: string;
}

/**
 * Scope a meter history query to the configured visualization horizon. The
 * upper bound includes the exact latest timestamp at second precision; it
 * does not represent the complete physical duration of that observation.
 */
export function historicalWindowForLatest(reading: Reading, horizonHours: number): HistoricalWindow {
  if (!Number.isFinite(horizonHours) || horizonHours <= 0) {
    throw new Error("History horizon must be a positive number of hours");
  }

  return {
    meterId: reading.meter_id,
    start: addSecondsNaive(reading.timestamp, -horizonHours * 60 * 60),
    end: exclusiveUpperBound(reading.timestamp),
  };
}

export function historicalWindowsForLatest(readings: Reading[], horizonHours: number): HistoricalWindow[] {
  return readings.map(reading => historicalWindowForLatest(reading, horizonHours));
}
