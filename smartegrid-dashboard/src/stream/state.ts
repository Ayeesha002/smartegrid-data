import type { Reading } from "../types";
import {
  addSecondsNaive,
  apiTimestamp,
  comparableTimestamp,
  compareTimestamps,
  exclusiveUpperBound,
} from "../utils/time";

export type LatestByMeter = Record<string, Reading>;
export type HistoryByMeter = Record<string, Reading[]>;

export const DEFAULT_HISTORY_HORIZON_HOURS = 24;
export const DEFAULT_HISTORY_HORIZON_MS = DEFAULT_HISTORY_HORIZON_HOURS * 60 * 60 * 1000;

export interface HistoryRetentionOptions {
  horizonMs?: number;
}

export function parseHistoryHorizonHours(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return DEFAULT_HISTORY_HORIZON_HOURS;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_HISTORY_HORIZON_HOURS;
}

function optionalValue<T>(incoming: T | null | undefined, existing: T | null | undefined): T | null | undefined {
  return incoming === undefined ? existing : incoming;
}

function mergeSameTimestamp(existing: Reading, incoming: Reading): Reading {
  const merged = { ...existing, ...incoming };
  return {
    ...merged,
    tariff_band: incoming.tariff_band ?? existing.tariff_band,
    estimated_cost_eur: incoming.estimated_cost_eur ?? existing.estimated_cost_eur,
    grid_emissions_kg_co2e: incoming.grid_emissions_kg_co2e ?? existing.grid_emissions_kg_co2e,
    anomaly: incoming.anomaly ?? existing.anomaly,
    anomaly_type: incoming.anomaly_type ?? existing.anomaly_type,
    building_id: incoming.building_id ?? existing.building_id,
    voltage_v: optionalValue(incoming.voltage_v, existing.voltage_v),
    current_a: optionalValue(incoming.current_a, existing.current_a),
    power_factor: optionalValue(incoming.power_factor, existing.power_factor),
    occupancy: optionalValue(incoming.occupancy, existing.occupancy),
    temperature_c: optionalValue(incoming.temperature_c, existing.temperature_c),
    tariff_rate_eur_per_kwh: optionalValue(incoming.tariff_rate_eur_per_kwh, existing.tariff_rate_eur_per_kwh),
    battery_charge_kwh: optionalValue(incoming.battery_charge_kwh, existing.battery_charge_kwh),
    battery_discharge_kwh: optionalValue(incoming.battery_discharge_kwh, existing.battery_discharge_kwh),
    battery_soc_kwh: optionalValue(incoming.battery_soc_kwh, existing.battery_soc_kwh),
    grid_import_kwh: optionalValue(incoming.grid_import_kwh, existing.grid_import_kwh),
    grid_export_kwh: optionalValue(incoming.grid_export_kwh, existing.grid_export_kwh),
    interval_seconds: optionalValue(incoming.interval_seconds, existing.interval_seconds),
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
  options: HistoryRetentionOptions = {},
): HistoryByMeter {
  const next: HistoryByMeter = { ...current };
  const grouped = new Map<string, Reading[]>();
  const horizonMs = options.horizonMs ?? DEFAULT_HISTORY_HORIZON_MS;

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
    if (horizonMs <= 0 || !Number.isFinite(horizonMs)) {
      next[meterId] = ordered;
      continue;
    }

    const latest = ordered[ordered.length - 1];
    const physicalEnd = latest.interval_seconds
      ? addSecondsNaive(latest.timestamp, latest.interval_seconds)
      : latest.timestamp;
    const cutoff = addSecondsNaive(physicalEnd, -horizonMs / 1000);
    next[meterId] = ordered.filter(reading => compareTimestamps(reading.timestamp, cutoff) >= 0);
  }

  return next;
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
