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
