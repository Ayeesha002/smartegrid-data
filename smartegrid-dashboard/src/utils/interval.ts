import type { Reading } from "../types";

/**
 * Return a supported source interval only when every selected reading exposes
 * the same explicit persisted interval. Timestamp spacing is publishing/data
 * arrival information and is not a measurement-duration contract.
 */
export function inferMeasurementIntervalSeconds(readings: Reading[]): number | undefined {
  const explicit = readings
    .map(reading => reading.interval_seconds)
    .filter((value): value is number => value !== null && value !== undefined);
  if (explicit.length !== readings.length || explicit.length === 0) return undefined;

  const values = [...new Set(explicit)];
  return values.length === 1 && (values[0] === 900 || values[0] === 3600) ? values[0] : undefined;
}

export function explicitMeasurementIntervals(readings: Reading[]): number[] {
  return [...new Set(
    readings
      .map(reading => reading.interval_seconds)
      .filter((value): value is number => value !== null && value !== undefined),
  )].sort((left, right) => left - right);
}
