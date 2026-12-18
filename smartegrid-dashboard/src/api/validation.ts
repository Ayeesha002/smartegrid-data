import type {
  EnergySummary,
  AIAlert,
  AIAnalysis,
  AIAnalysisMode,
  AIAnalysisSummary,
  AIConsumptionTrend,
  AIDailyTrend,
  AIFinding,
  AIHourlyProfile,
  AILoadShifting,
  AIRecommendation,
  AIStatus,
  AIFindingType,
  AnalysisAlert,
  AnalysisResponse,
  CarbonAnalysis,
  CostAnalysis,
  EnergyAnalysis,
  MeterAnalysisResult,
  HealthResponse,
  LatestReadingsResponse,
  Meter,
  MeterListResponse,
  Reading,
  ReadingsResponse,
} from "../types";
import { isNaiveTimestamp } from "../utils/time";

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

function nullableOrMissingNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  return numberValue(value, field);
}

function nonNegativeNumber(value: unknown, field: string): number {
  const parsed = numberValue(value, field);
  if (parsed < 0) throw new ApiProtocolError(`${field} must be non-negative`);
  return parsed;
}

function booleanValue(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") throw new ApiProtocolError(`${field} must be a boolean`);
  return value;
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  return stringValue(value, field);
}

function optionalNumber(value: unknown, field: string): number | null | undefined {
  if (value === undefined) return undefined;
  return nullableNumber(value, field);
}

function positiveInteger(value: unknown, field: string): number {
  const parsed = numberValue(value, field);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ApiProtocolError(`${field} must be a positive integer`);
  }
  return parsed;
}

function optionalInterval(value: unknown, required: boolean): number | null | undefined {
  if (value === undefined) {
    if (required) throw new ApiProtocolError("interval_seconds is required");
    return undefined;
  }
  return positiveInteger(value, "interval_seconds");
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

export function parseReading(value: unknown, options: { requireInterval?: boolean } = {}): Reading {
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

  const timestamp = stringValue(item.timestamp, "timestamp");
  if (options.requireInterval && !isNaiveTimestamp(timestamp)) {
    throw new ApiProtocolError("historical telemetry timestamps must be naive");
  }

  return {
    meter_id: stringValue(item.meter_id, "meter_id"),
    building_type: stringValue(item.building_type, "building_type"),
    timestamp,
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
    interval_seconds: optionalInterval(item.interval_seconds, options.requireInterval === true),
  };
}

export function parseBackendReading(value: unknown): Reading {
  return parseReading(value, { requireInterval: true });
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
    data: arrayValue(item.data, "data", parseBackendReading),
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
    data: arrayValue(item.data, "data", parseBackendReading),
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

function analysisStatus(value: unknown, field: string): MeterAnalysisResult["analysis_status"] {
  if (value !== "complete" && value !== "incomplete" && value !== "insufficient_history" && value !== "empty") {
    throw new ApiProtocolError(`${field} has an unsupported value`);
  }
  return value;
}

function rootAnalysisStatus(value: unknown): AnalysisResponse["analysis_status"] {
  if (value !== "complete" && value !== "partial" && value !== "empty") {
    throw new ApiProtocolError("analysis_status has an unsupported value");
  }
  return value;
}

function analysisMode(value: unknown): "business_logic" {
  if (value !== "business_logic") throw new ApiProtocolError("analysis_mode must be business_logic");
  return value;
}

function aiAnalysisMode(value: unknown, field: string): AIAnalysisMode {
  if (value !== "retrospective_batch" && value !== "live_causal") {
    throw new ApiProtocolError(`${field} has an unsupported value`);
  }
  return value;
}

function nullableAIAnalysisMode(value: unknown): AIAnalysisMode | null {
  if (value === null) return null;
  return aiAnalysisMode(value, "ai_analysis_mode");
}

function aiStatus(value: unknown): AIStatus {
  const allowed: AIStatus[] = [
    "not_requested",
    "complete",
    "incomplete_coverage",
    "insufficient_history",
    "empty",
    "unavailable_context",
  ];
  if (typeof value !== "string" || !allowed.includes(value as AIStatus)) {
    throw new ApiProtocolError("ai_status has an unsupported value");
  }
  return value as AIStatus;
}

function findingType(value: unknown): AIFindingType {
  if (value !== "anomaly" && value !== "spike" && value !== "wastage") {
    throw new ApiProtocolError("finding_type has an unsupported value");
  }
  return value;
}

function incompleteWindowPolicy(value: unknown): "exclude" | "include_partial" {
  if (value !== "exclude" && value !== "include_partial") {
    throw new ApiProtocolError("incomplete_window_policy has an unsupported value");
  }
  return value;
}

function numericArray(value: unknown, field: string): number[] {
  if (!Array.isArray(value)) throw new ApiProtocolError(`${field} must be an array`);
  return value.map(item => positiveInteger(item, field));
}

function ratioValue(value: unknown, field: string): number {
  const ratio = numberValue(value, field);
  if (ratio < 0 || ratio > 1) throw new ApiProtocolError(`${field} must be between zero and one`);
  return ratio;
}

function contextStatus(value: unknown, field: string): MeterAnalysisResult["cost_status"] {
  const allowed = new Set([
    "available",
    "unavailable_context",
    "insufficient_context",
    "incomplete_coverage",
    "insufficient_history",
    "empty",
  ]);
  if (typeof value !== "string" || !allowed.has(value)) {
    throw new ApiProtocolError(`${field} has an unsupported value`);
  }
  return value as MeterAnalysisResult["cost_status"];
}

function parseEnergyAnalysis(value: unknown): EnergyAnalysis {
  const item = record(value, "energy analysis");
  return {
    total_energy_kwh: numberValue(item.total_energy_kwh, "energy.total_energy_kwh"),
    solar_generation_kwh: numberValue(item.solar_generation_kwh, "energy.solar_generation_kwh"),
    grid_import_kwh: numberValue(item.grid_import_kwh, "energy.grid_import_kwh"),
    grid_export_kwh: numberValue(item.grid_export_kwh, "energy.grid_export_kwh"),
    battery_charge_kwh: numberValue(item.battery_charge_kwh, "energy.battery_charge_kwh"),
    battery_discharge_kwh: numberValue(item.battery_discharge_kwh, "energy.battery_discharge_kwh"),
    net_grid_energy_kwh: numberValue(item.net_grid_energy_kwh, "energy.net_grid_energy_kwh"),
  };
}

function parseCostAnalysis(value: unknown): CostAnalysis {
  const item = record(value, "cost analysis");
  return {
    peak_energy_kwh: numberValue(item.peak_energy_kwh, "cost.peak_energy_kwh"),
    off_peak_energy_kwh: numberValue(item.off_peak_energy_kwh, "cost.off_peak_energy_kwh"),
    weekend_energy_kwh: numberValue(item.weekend_energy_kwh, "cost.weekend_energy_kwh"),
    peak_cost_eur: numberValue(item.peak_cost_eur, "cost.peak_cost_eur"),
    off_peak_cost_eur: numberValue(item.off_peak_cost_eur, "cost.off_peak_cost_eur"),
    weekend_cost_eur: numberValue(item.weekend_cost_eur, "cost.weekend_cost_eur"),
    total_cost_eur: numberValue(item.total_cost_eur, "cost.total_cost_eur"),
    theoretical_cost_eur: numberValue(item.theoretical_cost_eur, "cost.theoretical_cost_eur"),
    energy_savings_eur: numberValue(item.energy_savings_eur, "cost.energy_savings_eur"),
    savings_percentage: numberValue(item.savings_percentage, "cost.savings_percentage"),
    export_revenue_eur: numberValue(item.export_revenue_eur, "cost.export_revenue_eur"),
    net_cost_eur: numberValue(item.net_cost_eur, "cost.net_cost_eur"),
  };
}

function parseCarbonAnalysis(value: unknown): CarbonAnalysis {
  const item = record(value, "carbon analysis");
  return {
    grid_import_kwh: numberValue(item.grid_import_kwh, "carbon.grid_import_kwh"),
    emission_factor_kg_co2e_per_kwh: nullableNumber(
      item.emission_factor_kg_co2e_per_kwh,
      "carbon.emission_factor_kg_co2e_per_kwh",
    ),
    carbon_emissions_kg_co2e: numberValue(item.carbon_emissions_kg_co2e, "carbon.carbon_emissions_kg_co2e"),
    carbon_emissions_tonnes_co2e: numberValue(
      item.carbon_emissions_tonnes_co2e,
      "carbon.carbon_emissions_tonnes_co2e",
    ),
    method: stringValue(item.method, "carbon.method"),
  };
}

function parseAnalysisAlert(value: unknown): AnalysisAlert {
  const item = record(value, "analysis alert");
  if (item.alert_source !== "business_logic_threshold") {
    throw new ApiProtocolError("analysis alert must be a Business Logic threshold alert");
  }
  const timestamp = stringValue(item.timestamp, "alert.timestamp");
  if (!isNaiveTimestamp(timestamp)) throw new ApiProtocolError("analysis alert timestamps must be naive");
  return {
    alert_id: stringValue(item.alert_id, "alert_id"),
    meter_id: stringValue(item.meter_id, "alert.meter_id"),
    alert_source: "business_logic_threshold",
    alert_type: stringValue(item.alert_type, "alert_type"),
    severity: stringValue(item.severity, "severity"),
    timestamp,
    message: stringValue(item.message, "message"),
    action: nullableOrMissingString(item.action, "action"),
  };
}

function parseAIAlert(value: unknown): AIAlert {
  const item = record(value, "AI alert");
  if (item.alert_source !== "ai_engine") {
    throw new ApiProtocolError("AI alert must have alert_source ai_engine");
  }
  const timestamp = stringValue(item.timestamp, "ai_alert.timestamp");
  if (!isNaiveTimestamp(timestamp)) throw new ApiProtocolError("AI alert timestamps must be naive");
  return {
    alert_id: stringValue(item.alert_id, "ai_alert.alert_id"),
    meter_id: stringValue(item.meter_id, "ai_alert.meter_id"),
    alert_source: "ai_engine",
    ai_analysis_mode: aiAnalysisMode(item.ai_analysis_mode, "ai_alert.ai_analysis_mode"),
    alert_type: stringValue(item.alert_type, "ai_alert.alert_type"),
    severity: stringValue(item.severity, "ai_alert.severity"),
    timestamp,
    message: stringValue(item.message, "ai_alert.message"),
    action: nullableOrMissingString(item.action, "ai_alert.action"),
  };
}

function nullableOrMissingString(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  return stringValue(value, field);
}

function parseAISummary(value: unknown): AIAnalysisSummary {
  const item = record(value, "AI analysis summary");
  return {
    total_readings: countValue(item.total_readings, "ai.summary.total_readings"),
    total_energy_kwh: nonNegativeNumber(item.total_energy_kwh, "ai.summary.total_energy_kwh"),
    total_anomalies: countValue(item.total_anomalies, "ai.summary.total_anomalies"),
    total_spikes: countValue(item.total_spikes, "ai.summary.total_spikes"),
    abnormal_spikes: countValue(item.abnormal_spikes, "ai.summary.abnormal_spikes"),
    normal_peaks: countValue(item.normal_peaks, "ai.summary.normal_peaks"),
    wastage_events: countValue(item.wastage_events, "ai.summary.wastage_events"),
    wastage_hours: countValue(item.wastage_hours, "ai.summary.wastage_hours"),
    potential_wasted_kwh: nonNegativeNumber(item.potential_wasted_kwh, "ai.summary.potential_wasted_kwh"),
    wastage_percentage: nonNegativeNumber(item.wastage_percentage, "ai.summary.wastage_percentage"),
    total_alerts: countValue(item.total_alerts, "ai.summary.total_alerts"),
    total_recommendations: countValue(item.total_recommendations, "ai.summary.total_recommendations"),
  };
}

function parseAIHourlyProfile(value: unknown): AIHourlyProfile {
  const item = record(value, "AI hourly profile");
  const hour = countValue(item.hour, "ai.hourly_profile.hour");
  if (hour > 23) throw new ApiProtocolError("ai.hourly_profile.hour must be between zero and twenty-three");
  const classification = item.classification;
  if (classification !== "PEAK" && classification !== "LOW" && classification !== "NORMAL") {
    throw new ApiProtocolError("ai.hourly_profile.classification has an unsupported value");
  }
  return {
    profile_id: stringValue(item.profile_id, "ai.hourly_profile.profile_id"),
    meter_id: stringValue(item.meter_id, "ai.hourly_profile.meter_id"),
    hour,
    average_kwh: nonNegativeNumber(item.average_kwh, "ai.hourly_profile.average_kwh"),
    median_kwh: nonNegativeNumber(item.median_kwh, "ai.hourly_profile.median_kwh"),
    observations: countValue(item.observations, "ai.hourly_profile.observations"),
    classification,
  };
}

function parseAIDailyTrend(value: unknown): AIDailyTrend {
  const item = record(value, "AI daily trend");
  return {
    trend_id: stringValue(item.trend_id, "ai.daily_trend.trend_id"),
    meter_id: stringValue(item.meter_id, "ai.daily_trend.meter_id"),
    date: stringValue(item.date, "ai.daily_trend.date"),
    energy_kwh: nonNegativeNumber(item.energy_kwh, "ai.daily_trend.energy_kwh"),
  };
}

function parseAIFinding(value: unknown): AIFinding {
  const item = record(value, "AI finding");
  const timestamp = stringValue(item.timestamp, "ai_finding.timestamp");
  if (!isNaiveTimestamp(timestamp)) throw new ApiProtocolError("AI finding timestamps must be naive");
  return {
    finding_id: stringValue(item.finding_id, "ai_finding.finding_id"),
    meter_id: stringValue(item.meter_id, "ai_finding.meter_id"),
    finding_type: findingType(item.finding_type),
    timestamp,
    energy_kwh: nonNegativeNumber(item.energy_kwh, "ai_finding.energy_kwh"),
  };
}

function parseAIConsumptionTrend(value: unknown): AIConsumptionTrend {
  const item = record(value, "AI consumption trend");
  const timestamp = stringValue(item.timestamp, "ai.consumption_trend.timestamp");
  if (!isNaiveTimestamp(timestamp)) throw new ApiProtocolError("AI trend timestamps must be naive");
  return {
    trend_id: stringValue(item.trend_id, "ai.consumption_trend.trend_id"),
    meter_id: stringValue(item.meter_id, "ai.consumption_trend.meter_id"),
    timestamp,
    energy_kwh: nonNegativeNumber(item.energy_kwh, "ai.consumption_trend.energy_kwh"),
    occupied: booleanValue(item.occupied, "ai.consumption_trend.occupied"),
    baseline_kwh: nullableOrMissingNumber(item.baseline_kwh, "ai.consumption_trend.baseline_kwh"),
    anomaly: booleanValue(item.anomaly, "ai.consumption_trend.anomaly"),
    spike: booleanValue(item.spike, "ai.consumption_trend.spike"),
    abnormal_spike: booleanValue(item.abnormal_spike, "ai.consumption_trend.abnormal_spike"),
    wastage: booleanValue(item.wastage, "ai.consumption_trend.wastage"),
    findings: arrayValue(item.findings, "ai.consumption_trend.findings", parseAIFinding),
  };
}

function parseAIRecommendation(value: unknown): AIRecommendation {
  const item = record(value, "AI recommendation");
  return {
    recommendation_id: stringValue(item.recommendation_id, "ai.recommendation.recommendation_id"),
    meter_id: stringValue(item.meter_id, "ai.recommendation.meter_id"),
    category: stringValue(item.category, "ai.recommendation.category"),
    priority: stringValue(item.priority, "ai.recommendation.priority"),
    message: stringValue(item.message, "ai.recommendation.message"),
    potential_savings_kwh: nullableOrMissingNumber(
      item.potential_savings_kwh,
      "ai.recommendation.potential_savings_kwh",
    ),
    peak_reduction_percentage: nullableOrMissingNumber(
      item.peak_reduction_percentage,
      "ai.recommendation.peak_reduction_percentage",
    ),
  };
}

function parseAILoadShifting(value: unknown): AILoadShifting {
  const item = record(value, "AI load shifting");
  const fromHour = countValue(item.from_hour, "ai.load_shifting.from_hour");
  const toHour = countValue(item.to_hour, "ai.load_shifting.to_hour");
  if (fromHour > 23 || toHour > 23) {
    throw new ApiProtocolError("AI load-shifting hours must be between zero and twenty-three");
  }
  return {
    scenario_id: stringValue(item.scenario_id, "ai.load_shifting.scenario_id"),
    meter_id: stringValue(item.meter_id, "ai.load_shifting.meter_id"),
    from_hour: fromHour,
    to_hour: toHour,
    shifted_kwh: nonNegativeNumber(item.shifted_kwh, "ai.load_shifting.shifted_kwh"),
    original_peak: nonNegativeNumber(item.original_peak, "ai.load_shifting.original_peak"),
    new_peak: nonNegativeNumber(item.new_peak, "ai.load_shifting.new_peak"),
    peak_reduction: nonNegativeNumber(item.peak_reduction, "ai.load_shifting.peak_reduction"),
    reduction_percentage: nonNegativeNumber(item.reduction_percentage, "ai.load_shifting.reduction_percentage"),
    recommendation: stringValue(item.recommendation, "ai.load_shifting.recommendation"),
  };
}

function parseNullableAILoadShifting(value: unknown): AILoadShifting | null {
  if (value === undefined) throw new ApiProtocolError("ai.load_shifting is required");
  return value === null ? null : parseAILoadShifting(value);
}

function parseAIAnalysis(value: unknown): AIAnalysis {
  const item = record(value, "AI analysis");
  const analysisInterval = positiveInteger(item.analysis_interval_seconds, "ai.analysis_interval_seconds");
  if (analysisInterval !== 3600) {
    throw new ApiProtocolError("AI analysis_interval_seconds must be 3600");
  }
  return {
    result_id: stringValue(item.result_id, "ai.result_id"),
    meter_id: stringValue(item.meter_id, "ai.meter_id"),
    ai_analysis_mode: aiAnalysisMode(item.ai_analysis_mode, "ai.ai_analysis_mode"),
    source_interval_seconds: positiveInteger(item.source_interval_seconds, "ai.source_interval_seconds"),
    analysis_interval_seconds: analysisInterval,
    source_reading_count: countValue(item.source_reading_count, "ai.source_reading_count"),
    complete_window_count: countValue(item.complete_window_count, "ai.complete_window_count"),
    incomplete_window_count: countValue(item.incomplete_window_count, "ai.incomplete_window_count"),
    insufficient_history: booleanValue(item.insufficient_history, "ai.insufficient_history"),
    summary: parseAISummary(item.summary),
    hourly_profile: arrayValue(item.hourly_profile, "ai.hourly_profile", parseAIHourlyProfile),
    daily_trends: arrayValue(item.daily_trends, "ai.daily_trends", parseAIDailyTrend),
    consumption_trends: arrayValue(item.consumption_trends, "ai.consumption_trends", parseAIConsumptionTrend),
    load_shifting: parseNullableAILoadShifting(item.load_shifting),
    recommendations: arrayValue(item.recommendations, "ai.recommendations", parseAIRecommendation),
    alerts: arrayValue(item.alerts, "ai.alerts", parseAIAlert),
  };
}

function parseMeterAnalysisResult(value: unknown): MeterAnalysisResult {
  const item = record(value, "meter analysis result");
  const intervals = numericArray(item.measurement_intervals_seconds, "measurement_intervals_seconds");
  const measurementInterval = item.measurement_interval_seconds === null
    ? null
    : positiveInteger(item.measurement_interval_seconds, "measurement_interval_seconds");
  const alerts = arrayValue(item.alerts, "alerts", parseAnalysisAlert);
  return {
    result_id: stringValue(item.result_id, "result_id"),
    meter_id: stringValue(item.meter_id, "meter_id"),
    analysis_status: analysisStatus(item.analysis_status, "meter analysis_status"),
    source_reading_count: countValue(item.source_reading_count, "source_reading_count"),
    analyzed_reading_count: countValue(item.analyzed_reading_count, "analyzed_reading_count"),
    measurement_interval_seconds: measurementInterval,
    measurement_intervals_seconds: intervals,
    source_coverage_seconds: countValue(item.source_coverage_seconds, "source_coverage_seconds"),
    source_coverage_ratio: ratioValue(item.source_coverage_ratio, "source_coverage_ratio"),
    analyzed_coverage_seconds: countValue(item.analyzed_coverage_seconds, "analyzed_coverage_seconds"),
    window_count: countValue(item.window_count, "window_count"),
    complete_window_count: countValue(item.complete_window_count, "complete_window_count"),
    incomplete_window_count: countValue(item.incomplete_window_count, "incomplete_window_count"),
    energy: parseEnergyAnalysis(item.energy),
    cost: item.cost === null ? null : parseCostAnalysis(item.cost),
    cost_status: contextStatus(item.cost_status, "cost_status"),
    carbon: item.carbon === null ? null : parseCarbonAnalysis(item.carbon),
    carbon_status: contextStatus(item.carbon_status, "carbon_status"),
    ai_status: aiStatus(item.ai_status),
    ai_status_reason: nullableString(item.ai_status_reason, "ai_status_reason"),
    ai_analysis: item.ai_analysis === null ? null : parseAIAnalysis(item.ai_analysis),
    alerts,
  };
}

export function parseAnalysisResponse(value: unknown): AnalysisResponse {
  const item = record(value, "analysis response");
  const meterIds = arrayValue(item.meter_ids, "meter_ids", (meterId) => stringValue(meterId, "meter_id"));
  const results = arrayValue(item.results, "results", parseMeterAnalysisResult);
  const start = stringValue(item.start, "start");
  const end = stringValue(item.end, "end");
  if (!isNaiveTimestamp(start) || !isNaiveTimestamp(end)) {
    throw new ApiProtocolError("analysis timestamps must be naive");
  }
  return {
    analysis_id: stringValue(item.analysis_id, "analysis_id"),
    analysis_mode: analysisMode(item.analysis_mode),
    ai_analysis_mode: nullableAIAnalysisMode(item.ai_analysis_mode),
    analysis_status: rootAnalysisStatus(item.analysis_status),
    meter_ids: meterIds,
    start,
    end,
    analysis_interval_seconds: positiveInteger(item.analysis_interval_seconds, "analysis_interval_seconds"),
    aggregation_interval_seconds: positiveInteger(
      item.aggregation_interval_seconds,
      "aggregation_interval_seconds",
    ),
    incomplete_window_policy: incompleteWindowPolicy(item.incomplete_window_policy),
    source_reading_count: countValue(item.source_reading_count, "source_reading_count"),
    analyzed_reading_count: countValue(item.analyzed_reading_count, "analyzed_reading_count"),
    results,
  };
}
