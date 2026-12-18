export function AnalyticsMetric({
  value,
  suffix = "",
  precision = 2,
  unavailableLabel = "Unavailable",
}: {
  value: number | null | undefined;
  suffix?: string;
  precision?: number;
  unavailableLabel?: string;
}) {
  return value === null || value === undefined
    ? unavailableLabel
    : `${value.toFixed(precision)}${suffix}`;
}
