// One row of energy_readings_7d.csv (the fields the dashboard uses).
// Same shape the FastAPI WebSocket should send, so the UI works with either source.
export interface Reading {
  timestamp: string;
  meter_id: string;
  building_type: string;
  power_w: number;
  energy_kwh: number;
  tariff_band: "off_peak" | "peak" | "weekend" | string;
  estimated_cost_eur: number;
  anomaly: number;
  anomaly_type: string;
  solar_generation_kwh: number;
  grid_emissions_kg_co2e: number;
}
export interface Building { meter_id: string; building_id: string; building_type: string; floor_area_m2: number; has_solar: number; has_battery: number; }
