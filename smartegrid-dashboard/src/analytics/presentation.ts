import type { AIAnalysisMode } from "../types";

export type AnalyticsUnavailableReason =
  | "backend-contract-pending"
  | "tariff-context-unavailable"
  | "carbon-context-unavailable"
  | "not-configured";

export type AnalyticsViewState<T> =
  | { status: "loading" }
  | { status: "empty"; detail?: string }
  | { status: "unavailable"; reason: AnalyticsUnavailableReason; detail: string }
  | { status: "insufficient-history"; availableObservations: number; requiredObservations: number; detail?: string }
  | { status: "error"; detail: string }
  | { status: "available"; data: T };

export function analyticsStateLabel<T>(state: AnalyticsViewState<T>): string {
  switch (state.status) {
    case "loading": return "Loading analytical data…";
    case "empty": return state.detail ?? "No observations are available for this selection.";
    case "unavailable": return state.detail;
    case "insufficient-history": {
      const detail = state.detail ?? "There is not enough history to calculate this result.";
      return `${detail} (${state.availableObservations}/${state.requiredObservations} observations)`;
    }
    case "error": return state.detail;
    case "available": return "Available";
  }
}

export function humanizeLabel(value: string): string {
  return value
    .replace(/^(business_logic_threshold|ai_engine)_?/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, character => character.toUpperCase());
}

export function analysisModeLabel(mode: AIAnalysisMode | null | undefined): string {
  if (mode === "retrospective_batch") return "Retrospective analysis";
  if (mode === "live_causal") return "Live causal analysis";
  return "Business Logic analysis";
}

export function scopeLabel(meterIds: string[], meterId?: string): string {
  return meterId ? `Meter ${meterId}` : `${meterIds.length} monitored meter${meterIds.length === 1 ? "" : "s"}`;
}
