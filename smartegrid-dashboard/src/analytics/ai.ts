import type {
  AIAlert,
  AIAnalysis,
  AIFinding,
  AILoadShifting,
  AIRecommendation,
  AnalysisResponse,
} from "../types";

export function aiResults(response: AnalysisResponse): AIAnalysis[] {
  return response.results.flatMap(result => result.ai_analysis ? [result.ai_analysis] : []);
}

function uniqueById<T, K extends keyof T>(items: T[], key: K): T[] {
  return [...new Map(items.map(item => [String(item[key]), item])).values()];
}

export function aiAlerts(response: AnalysisResponse): AIAlert[] {
  return uniqueById(aiResults(response).flatMap(result => result.alerts), "alert_id")
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

export function aiFindings(response: AnalysisResponse): AIFinding[] {
  return uniqueById(
    aiResults(response).flatMap(result => result.consumption_trends.flatMap(trend => trend.findings)),
    "finding_id",
  ).sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

export function aiRecommendations(response: AnalysisResponse): AIRecommendation[] {
  return uniqueById(aiResults(response).flatMap(result => result.recommendations), "recommendation_id");
}

export function aiLoadShifting(response: AnalysisResponse): AILoadShifting[] {
  return uniqueById(
    aiResults(response).flatMap(result => result.load_shifting ? [result.load_shifting] : []),
    "scenario_id",
  );
}
