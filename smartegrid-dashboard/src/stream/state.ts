import type { Reading } from "../types";
import { addMinutesNaive, apiTimestamp, comparableTimestamp, compareTimestamps } from "../utils/time";

export type LatestByMeter = Record<string, Reading>;
export type HistoryByMeter = Record<string, Reading[]>;

function mergeSameTimestamp(existing: Reading, incoming: Reading): Reading {
  const merged = { ...existing, ...incoming };
  return {
    ...merged,
    tariff_band: incoming.tariff_band ?? existing.tariff_band,
    estimated_cost_eur: incoming.estimated_cost_eur ?? existing.estimated_cost_eur,
    grid_emissions_kg_co2e: incoming.grid_emissions_kg_co2e ?? existing.grid_emissions_kg_co2e,
    anomaly: incoming.anomaly ?? existing.anomaly,
    anomaly_type: incoming.anomaly_type ?? existing.anomaly_type,
  };
}

export function mergeLatest(
  current: LatestByMeter,
  incoming: Reading[],
): LatestByMeter {
  const next = { ...current };

  for (const reading of incoming) {
    const existing = next[reading.meter_id];
    if (!existing) {
      next[reading.meter_id] = reading;
      continue;
    }

    const order = compareTimestamps(reading.timestamp, existing.timestamp);
    if (order > 0) next[reading.meter_id] = reading;
    else if (order === 0) next[reading.meter_id] = mergeSameTimestamp(existing, reading);
  }

  return next;
}

export function mergeHistory(
  current: HistoryByMeter,
  incoming: Reading[],
  windowSize = 96,
): HistoryByMeter {
  const next: HistoryByMeter = { ...current };
  const grouped = new Map<string, Reading[]>();

  for (const reading of incoming) {
    const values = grouped.get(reading.meter_id) ?? [];
    values.push(reading);
    grouped.set(reading.meter_id, values);
  }

  for (const [meterId, readings] of grouped) {
    const byTimestamp = new Map<string, Reading>(
      (next[meterId] ?? []).map(reading => [comparableTimestamp(reading.timestamp), reading]),
    );

    for (const reading of readings) {
      const key = comparableTimestamp(reading.timestamp);
      const existing = byTimestamp.get(key);
      byTimestamp.set(key, existing ? mergeSameTimestamp(existing, reading) : reading);
    }

    const ordered = [...byTimestamp.values()].sort((left, right) =>
      compareTimestamps(left.timestamp, right.timestamp),
    );
    next[meterId] = windowSize > 0 ? ordered.slice(-windowSize) : ordered;
  }

  return next;
}

export function readingRange(readings: Reading[]): { start: string; end: string } | null {
  if (readings.length === 0) return null;

  const ordered = [...readings].sort((left, right) =>
    compareTimestamps(left.timestamp, right.timestamp),
  );
  const start = apiTimestamp(ordered[0].timestamp);
  const end = addMinutesNaive(ordered[ordered.length - 1].timestamp, 15);
  return { start, end };
}
