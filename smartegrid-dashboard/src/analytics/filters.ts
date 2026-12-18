export interface AlertFilter {
  meterId: string;
  severity: string;
  alertType: string;
}

export interface RecommendationFilter {
  meterId: string;
  category: string;
  priority: string;
}

export function filterAlerts<T extends { meter_id: string; severity: string; alert_type: string }>(
  items: T[],
  filter: AlertFilter,
): T[] {
  return items.filter(item => (
    (filter.meterId === "all" || item.meter_id === filter.meterId)
    && (filter.severity === "all" || item.severity === filter.severity)
    && (filter.alertType === "all" || item.alert_type === filter.alertType)
  ));
}

export function filterRecommendations<T extends { meter_id: string; category: string; priority: string }>(
  items: T[],
  filter: RecommendationFilter,
): T[] {
  return items.filter(item => (
    (filter.meterId === "all" || item.meter_id === filter.meterId)
    && (filter.category === "all" || item.category === filter.category)
    && (filter.priority === "all" || item.priority === filter.priority)
  ));
}
