// The backend ProcessedReading contract and the compatible CSV projection.
export interface Reading {
  timestamp: string;
  meter_id: string;
  building_type: string;
  power_w: number;
  energy_kwh: number;
  solar_generation_kwh: number;
  tariff_band: string | null;
  estimated_cost_eur: number | null;
  grid_emissions_kg_co2e: number | null;
  anomaly: 0 | 1 | null;
  anomaly_type: string | null;

  // These fields are optional because the current ProcessedReading REST and
  // WebSocket payloads do not expose the complete source telemetry row. The
  // CSV demo retains them, and future documented backend payloads may provide
  // them without changing the existing required contract.
  building_id?: string;
  voltage_v?: number | null;
  current_a?: number | null;
  power_factor?: number | null;
  occupancy?: number | boolean | null;
  temperature_c?: number | null;
  tariff_rate_eur_per_kwh?: number | null;
  battery_charge_kwh?: number | null;
  battery_discharge_kwh?: number | null;
  battery_soc_kwh?: number | null;
  grid_import_kwh?: number | null;
  grid_export_kwh?: number | null;

  // Measurement interval is source metadata, not a publishing cadence or an
  // analytical aggregation interval. It is intentionally optional until the
  // backend contract exposes a documented field for it.
  measurement_interval_seconds?: number | null;
}

export interface Meter {
  meter_id: string;
  building_id: string;
  building_type: string;
  name: string | null;
}

export interface Building {
  meter_id: string;
  building_id: string;
  building_type: string;
  floor_area_m2?: number;
  has_solar?: number;
  has_battery?: number;
}

export interface HealthResponse {
  status: string;
  version: string;
}

export interface MeterListResponse {
  count: number;
  data: Meter[];
}

export interface LatestReadingsResponse {
  count: number;
  data: Reading[];
}

export interface ReadingsResponse {
  meter_id: string | null;
  start: string | null;
  end: string | null;
  count: number;
  limit: number;
  offset: number;
  data: Reading[];
}

export interface EnergySummary {
  meter_id: string | null;
  start: string;
  end: string;
  reading_count: number;
  total_energy_kwh: number;
  average_power_w: number | null;
  peak_power_w: number | null;
  total_solar_generation_kwh: number;
  total_cost_eur: number | null;
  total_emissions_kg_co2e: number | null;
  anomaly_count: number | null;
}

export interface TelemetryUpdatedEvent {
  type: "telemetry.updated";
  version: "1.0";
  data: Reading[];
}
