export function comparableTimestamp(timestamp: string): string {
  return timestamp.trim().replace(" ", "T");
}

export function compareTimestamps(left: string, right: string): number {
  const a = comparableTimestamp(left);
  const b = comparableTimestamp(right);

  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Keep the backend's timezone-naive timestamp convention at the API boundary. */
export function apiTimestamp(timestamp: string): string {
  const normalized = comparableTimestamp(timestamp);
  if (/[zZ]|[+-]\d\d:\d\d$/.test(normalized)) return normalized;
  return normalized.slice(0, 19);
}

function naiveCalendarValue(timestamp: string): Date {
  const normalized = apiTimestamp(timestamp);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(normalized);

  if (!match) throw new Error(`Invalid timezone-naive timestamp: ${timestamp}`);

  return new Date(Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6]),
  ));
}

function formatNaiveCalendarValue(value: Date): string {
  return value.toISOString().slice(0, 19);
}

/**
 * Perform calendar arithmetic on a timezone-naive source timestamp.
 *
 * Date.UTC is used as a stable arithmetic coordinate only; it does not assign
 * UTC to the source measurement or change the timestamp's meaning.
 */
export function addSecondsNaive(timestamp: string, seconds: number): string {
  const value = naiveCalendarValue(timestamp);
  value.setUTCSeconds(value.getUTCSeconds() + seconds);
  return formatNaiveCalendarValue(value);
}

export function addMinutesNaive(timestamp: string, minutes: number): string {
  return addSecondsNaive(timestamp, minutes * 60);
}

/** Difference between two naive calendar timestamps, without timezone conversion. */
export function differenceNaiveMs(later: string, earlier: string): number {
  return naiveCalendarValue(later).getTime() - naiveCalendarValue(earlier).getTime();
}

/**
 * Build an exclusive upper query bound at the current API timestamp precision.
 * Current API timestamps have second precision, so this includes the exact
 * timestamp without claiming coverage of the measurement's physical interval.
 */
export function exclusiveUpperBound(timestamp: string): string {
  return addSecondsNaive(timestamp, 1);
}

/** Calendar weekday helper for naive timestamps. */
export function naiveDayOfWeek(timestamp: string): number {
  return naiveCalendarValue(timestamp).getUTCDay();
}
