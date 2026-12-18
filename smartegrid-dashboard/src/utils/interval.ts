import type { Reading } from "../types";
import { compareTimestamps, differenceNaiveMs } from "./time";

/**
 * Return a supported source interval only when the data provides explicit
 * metadata or a regular 900/3600-second cadence. Irregular spacing is left
 * unknown rather than being assigned a default interval.
 */
export function inferMeasurementIntervalSeconds(readings: Reading[]): number | undefined {
  const explicit = readings
    .map(reading => reading.measurement_interval_seconds)
    .filter((value): value is number => value !== null && value !== undefined);
  if (explicit.length > 0) {
    const values = [...new Set(explicit)];
    return values.length === 1 && (values[0] === 900 || values[0] === 3600) ? values[0] : undefined;
  }

  const candidates = new Set<number>();
  const byMeter = new Map<string, Reading[]>();
  readings.forEach(reading => {
    const values = byMeter.get(reading.meter_id) ?? [];
    values.push(reading);
    byMeter.set(reading.meter_id, values);
  });

  for (const values of byMeter.values()) {
    const ordered = [...values].sort((left, right) => compareTimestamps(left.timestamp, right.timestamp));
    const differences: number[] = [];
    for (let index = 1; index < ordered.length; index += 1) {
      const difference = differenceNaiveMs(ordered[index].timestamp, ordered[index - 1].timestamp) / 1000;
      if (difference > 0) differences.push(difference);
    }
    if (!differences.length) continue;
    const candidate = Math.min(...differences);
    if ((candidate === 900 || candidate === 3600) && differences.every(value => value % candidate === 0)) {
      candidates.add(candidate);
    } else {
      return undefined;
    }
  }

  return candidates.size === 1 ? [...candidates][0] : undefined;
}
