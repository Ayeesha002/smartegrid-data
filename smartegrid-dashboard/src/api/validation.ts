import type {
  EnergySummary,
  HealthResponse,
  LatestReadingsResponse,
  Meter,
  MeterListResponse,
  Reading,
  ReadingsResponse,
} from "../types";

export class ApiProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiProtocolError";
  }
}

type UnknownRecord = Record<string, unknown>;

function record(value: unknown, context: string): UnknownRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiProtocolError(`${context} must be an object`);
  }

  return value as UnknownRecord;
}

function stringValue(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiProtocolError(`${field} must be a non-empty string`);
  }

  return value;
}

function nullableString(value: unknown, field: string): string | null {
  if (value === null) return null;
  return stringValue(value, field);
}

function numberValue(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ApiProtocolError(`${field} must be a finite number`);
  }

  return value;
}

function nullableNumber(value: unknown, field: string): number | null {
  if (value === null) return null;
  return numberValue(value, field);
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  return stringValue(value, field);
}

function optionalNumber(value: unknown, field: string): number | null | undefined {
  if (value === undefined) return undefined;
  return nullableNumber(value, field);
}

function optionalOccupancy(value: unknown): number | boolean | null | undefined {
  if (value === undefined || value === null || typeof value === "boolean") return value;
  return numberValue(value, "occupancy");
}

function countValue(value: unknown, field: string): number {
  const count = numberValue(value, field);
  if (!Number.isInteger(count) || count < 0) {
    throw new ApiProtocolError(`${field} must be a non-negative integer`);
  }

  return count;
}

function limitValue(value: unknown): number {
  const limit = countValue(value, "limit");
  if (limit === 0) throw new ApiProtocolError("limit must be greater than zero");
  return limit;
}

export function parseReading(value: unknown): Reading {
  const item = record(value, "reading");
  const anomaly = item.anomaly;

  if (anomaly !== null && anomaly !== 0 && anomaly !== 1) {
    throw new ApiProtocolError("anomaly must be 0, 1, or null");
  }

  const power = numberValue(item.power_w, "power_w");
  const energy = numberValue(item.energy_kwh, "energy_kwh");
  const solar = numberValue(item.solar_generation_kwh, "solar_generation_kwh");

  if (power < 0 || energy < 0 || solar < 0) {
    throw new ApiProtocolError("energy measurements cannot be negative");
  }

  return {
    meter_id: stringValue(item.meter_id, "meter_id"),
    building_type: stringValue(item.building_type, "building_type"),
    timestamp: stringValue(item.timestamp, "timestamp"),
    power_w: power,
    energy_kwh: energy,
    solar_generation_kwh: solar,
    tariff_band: nullableString(item.tariff_band, "tariff_band"),
    estimated_cost_eur: nullableNumber(item.estimated_cost_eur, "estimated_cost_eur"),
    grid_emissions_kg_co2e: nullableNumber(item.grid_emissions_kg_co2e, "grid_emissions_kg_co2e"),
    anomaly,
    anomaly_type: nullableString(item.anomaly_type, "anomaly_type"),
    building_id: optionalString(item.building_id, "building_id"),
    voltage_v: optionalNumber(item.voltage_v, "voltage_v"),
    current_a: optionalNumber(item.current_a, "current_a"),
    power_factor: optionalNumber(item.power_factor, "power_factor"),
    occupancy: optionalOccupancy(item.occupancy),
    temperature_c: optionalNumber(item.temperature_c, "temperature_c"),
    tariff_rate_eur_per_kwh: optionalNumber(item.tariff_rate_eur_per_kwh, "tariff_rate_eur_per_kwh"),
    battery_charge_kwh: optionalNumber(item.battery_charge_kwh, "battery_charge_kwh"),
    battery_discharge_kwh: optionalNumber(item.battery_discharge_kwh, "battery_discharge_kwh"),
    battery_soc_kwh: optionalNumber(item.battery_soc_kwh, "battery_soc_kwh"),
    grid_import_kwh: optionalNumber(item.grid_import_kwh, "grid_import_kwh"),
    grid_export_kwh: optionalNumber(item.grid_export_kwh, "grid_export_kwh"),
    measurement_interval_seconds: optionalNumber(
      item.measurement_interval_seconds,
      "measurement_interval_seconds",
    ),
  };
}

export function parseMeter(value: unknown): Meter {
  const item = record(value, "meter");

  return {
    meter_id: stringValue(item.meter_id, "meter_id"),
    building_id: stringValue(item.building_id, "building_id"),
    building_type: stringValue(item.building_type, "building_type"),
    name: nullableString(item.name, "name"),
  };
}

function arrayValue<T>(value: unknown, field: string, parser: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new ApiProtocolError(`${field} must be an array`);
  return value.map(parser);
}

export function parseHealthResponse(value: unknown): HealthResponse {
  const item = record(value, "health response");
  return {
    status: stringValue(item.status, "status"),
    version: stringValue(item.version, "version"),
  };
}

export function parseMeterListResponse(value: unknown): MeterListResponse {
  const item = record(value, "meter list response");
  return {
    count: countValue(item.count, "count"),
    data: arrayValue(item.data, "data", parseMeter),
  };
}

export function parseLatestReadingsResponse(value: unknown): LatestReadingsResponse {
  const item = record(value, "latest readings response");
  return {
    count: countValue(item.count, "count"),
    data: arrayValue(item.data, "data", parseReading),
  };
}

export function parseReadingsResponse(value: unknown): ReadingsResponse {
  const item = record(value, "readings response");

  return {
    meter_id: nullableString(item.meter_id, "meter_id"),
    start: nullableString(item.start, "start"),
    end: nullableString(item.end, "end"),
    count: countValue(item.count, "count"),
    limit: limitValue(item.limit),
    offset: countValue(item.offset, "offset"),
    data: arrayValue(item.data, "data", parseReading),
  };
}

export function parseEnergySummary(value: unknown): EnergySummary {
  const item = record(value, "energy summary");

  return {
    meter_id: nullableString(item.meter_id, "meter_id"),
    start: stringValue(item.start, "start"),
    end: stringValue(item.end, "end"),
    reading_count: countValue(item.reading_count, "reading_count"),
    total_energy_kwh: numberValue(item.total_energy_kwh, "total_energy_kwh"),
    average_power_w: nullableNumber(item.average_power_w, "average_power_w"),
    peak_power_w: nullableNumber(item.peak_power_w, "peak_power_w"),
    total_solar_generation_kwh: numberValue(item.total_solar_generation_kwh, "total_solar_generation_kwh"),
    total_cost_eur: nullableNumber(item.total_cost_eur, "total_cost_eur"),
    total_emissions_kg_co2e: nullableNumber(item.total_emissions_kg_co2e, "total_emissions_kg_co2e"),
    anomaly_count: nullableNumber(item.anomaly_count, "anomaly_count"),
  };
}
