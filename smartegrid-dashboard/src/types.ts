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

  // The backend exposes the persisted source observation duration. It is
  // optional here so the CSV demo and legacy fixtures can remain compatible;
  // backend REST/WebSocket parsers require it.
  interval_seconds?: number | null;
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

export type IncompleteWindowPolicy = "exclude" | "include_partial";
export type AnalysisMode = "business_logic";
export type RootAnalysisStatus = "complete" | "partial" | "empty";
export type MeterAnalysisStatus = "complete" | "incomplete" | "insufficient_history" | "empty";
export type ContextStatus =
  | "available"
  | "unavailable_context"
  | "insufficient_context"
  | "incomplete_coverage"
  | "insufficient_history"
  | "empty";

export interface AnalysisRequest {
  meter_ids: string[];
  start: string;
  end: string;
  aggregation_interval_seconds: number;
  incomplete_window_policy: IncompleteWindowPolicy;
  analysis_mode?: AnalysisMode;
}

export interface EnergyAnalysis {
  total_energy_kwh: number;
  solar_generation_kwh: number;
  grid_import_kwh: number;
  grid_export_kwh: number;
  battery_charge_kwh: number;
  battery_discharge_kwh: number;
  net_grid_energy_kwh: number;
}

export interface CostAnalysis {
  peak_energy_kwh: number;
  off_peak_energy_kwh: number;
  weekend_energy_kwh: number;
  peak_cost_eur: number;
  off_peak_cost_eur: number;
  weekend_cost_eur: number;
  total_cost_eur: number;
  theoretical_cost_eur: number;
  energy_savings_eur: number;
  savings_percentage: number;
  export_revenue_eur: number;
  net_cost_eur: number;
}

export interface CarbonAnalysis {
  grid_import_kwh: number;
  emission_factor_kg_co2e_per_kwh: number | null;
  carbon_emissions_kg_co2e: number;
  carbon_emissions_tonnes_co2e: number;
  method: string;
}

export interface AnalysisAlert {
  alert_id: string;
  meter_id: string;
  alert_source: "business_logic_threshold";
  alert_type: string;
  severity: string;
  timestamp: string;
  message: string;
  action: string | null;
}

export interface MeterAnalysisResult {
  result_id: string;
  meter_id: string;
  analysis_status: MeterAnalysisStatus;
  source_reading_count: number;
  analyzed_reading_count: number;
  measurement_interval_seconds: number | null;
  measurement_intervals_seconds: number[];
  source_coverage_seconds: number;
  source_coverage_ratio: number;
  analyzed_coverage_seconds: number;
  window_count: number;
  complete_window_count: number;
  incomplete_window_count: number;
  energy: EnergyAnalysis;
  cost: CostAnalysis | null;
  cost_status: ContextStatus;
  carbon: CarbonAnalysis | null;
  carbon_status: ContextStatus;
  alerts: AnalysisAlert[];
}

export interface AnalysisResponse {
  analysis_id: string;
  analysis_mode: AnalysisMode;
  analysis_status: RootAnalysisStatus;
  meter_ids: string[];
  start: string;
  end: string;
  analysis_interval_seconds: number;
  aggregation_interval_seconds: number;
  incomplete_window_policy: IncompleteWindowPolicy;
  source_reading_count: number;
  analyzed_reading_count: number;
  results: MeterAnalysisResult[];
}
