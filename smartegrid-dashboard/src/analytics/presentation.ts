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
