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

export function addMinutesNaive(timestamp: string, minutes: number): string {
  const normalized = apiTimestamp(timestamp);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(normalized);

  if (!match) throw new Error(`Invalid timezone-naive timestamp: ${timestamp}`);

  const value = new Date(Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6]),
  ));

  value.setUTCMinutes(value.getUTCMinutes() + minutes);

  return value.toISOString().slice(0, 19);
}
