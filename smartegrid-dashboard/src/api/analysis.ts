import type { AnalysisRequest, AIAnalysisMode } from "../types";
import { compareTimestamps, isNaiveTimestamp } from "../utils/time";

export function validateAnalysisRequest(request: AnalysisRequest): void {
  if (request.meter_ids.length < 1 || request.meter_ids.length > 10) {
    throw new Error("Business Logic analysis requires between one and ten meters");
  }
  if (request.meter_ids.some(meterId => meterId.trim() === "")
    || new Set(request.meter_ids).size !== request.meter_ids.length) {
    throw new Error("Business Logic analysis meter IDs must be distinct and non-empty");
  }
  if (!isNaiveTimestamp(request.start) || !isNaiveTimestamp(request.end)) {
    throw new Error("Business Logic analysis timestamps must be naive");
  }
  if (compareTimestamps(request.start, request.end) >= 0) {
    throw new Error("Business Logic analysis start must be before end");
  }
  if (!Number.isInteger(request.aggregation_interval_seconds) || request.aggregation_interval_seconds <= 0) {
    throw new Error("Business Logic analysis interval must be a positive integer");
  }
  if (request.incomplete_window_policy !== "exclude" && request.incomplete_window_policy !== "include_partial") {
    throw new Error("Business Logic analysis incomplete-window policy is unsupported");
  }
  if (request.analysis_mode !== undefined && request.analysis_mode !== "business_logic") {
    throw new Error("Business Logic analysis mode is unsupported");
  }
  if (
    request.ai_analysis_mode !== undefined
    && request.ai_analysis_mode !== null
    && request.ai_analysis_mode !== "retrospective_batch"
    && request.ai_analysis_mode !== "live_causal"
  ) {
    throw new Error("AI analysis mode is unsupported");
  }
  if (request.ai_analysis_mode !== undefined && request.ai_analysis_mode !== null
    && request.aggregation_interval_seconds !== 3600) {
    throw new Error("AI analysis requires a 3600-second aggregation interval");
  }
}

export function analysisRequestBody(request: AnalysisRequest): AnalysisRequest {
  validateAnalysisRequest(request);
  return {
    ...request,
    analysis_mode: request.analysis_mode ?? "business_logic",
  };
}

export function isAIAnalysisMode(value: string): value is AIAnalysisMode {
  return value === "retrospective_batch" || value === "live_causal";
}
