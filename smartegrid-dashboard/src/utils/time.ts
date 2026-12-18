interface ParsedTimestamp {
  date: Date;
  microseconds: number;
  precision: number;
  base: string;
  zone?: string;
}

const TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?([zZ]|[+-]\d{2}:\d{2})?$/;

function normalizedTimestamp(timestamp: string): string {
  return timestamp.trim().replace(" ", "T");
}

function parseTimestamp(timestamp: string): ParsedTimestamp {
  const normalized = normalizedTimestamp(timestamp);
  const match = TIMESTAMP_PATTERN.exec(normalized);
  if (!match) throw new Error(`Invalid timestamp: ${timestamp}`);

  const [, year, month, day, hour, minute, second, fraction = "", zone] = match;
  const date = new Date(Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  ));
  if (!Number.isFinite(date.getTime())) throw new Error(`Invalid timestamp: ${timestamp}`);
  if (
    date.getUTCFullYear() !== Number(year)
    || date.getUTCMonth() !== Number(month) - 1
    || date.getUTCDate() !== Number(day)
    || date.getUTCHours() !== Number(hour)
    || date.getUTCMinutes() !== Number(minute)
    || date.getUTCSeconds() !== Number(second)
  ) throw new Error(`Invalid timestamp: ${timestamp}`);

  return {
    date,
    microseconds: Number(fraction.padEnd(6, "0")),
    precision: fraction.length,
    base: `${year}-${month}-${day}T${hour}:${minute}:${second}`,
    zone,
  };
}

function requireNaive(parsed: ParsedTimestamp, timestamp: string): void {
  if (parsed.zone) throw new Error(`Timezone-aware timestamp is not supported: ${timestamp}`);
}

function formatNaive(date: Date, microseconds: number, precision: number): string {
  const base = date.toISOString().slice(0, 19);
  if (precision <= 0) return base;
  const fraction = String(Math.max(0, Math.min(999999, microseconds)))
    .padStart(6, "0")
    .slice(0, precision);
  return `${base}.${fraction}`;
}

function fractionalPrecision(seconds: number): number {
  if (Number.isInteger(seconds)) return 0;
  const text = String(seconds);
  const decimal = text.includes("e") ? 6 : (text.split(".")[1] ?? "").length;
  return Math.min(6, decimal);
}

/** Preserve the backend's naive timestamp representation at API boundaries. */
export function apiTimestamp(timestamp: string): string {
  const parsed = parseTimestamp(timestamp);
  const fraction = parsed.precision > 0
    ? `.${String(parsed.microseconds).padStart(6, "0").slice(0, parsed.precision)}`
    : "";
  return `${parsed.base}${fraction}${parsed.zone ?? ""}`;
}

export function isNaiveTimestamp(timestamp: string): boolean {
  try {
    return !parseTimestamp(timestamp).zone;
  } catch {
    return false;
  }
}

export function comparableTimestamp(timestamp: string): string {
  const parsed = parseTimestamp(timestamp);
  if (parsed.zone) return apiTimestamp(timestamp);
  return `${parsed.base}.${String(parsed.microseconds).padStart(6, "0")}`;
}

export function compareTimestamps(left: string, right: string): number {
  const a = comparableTimestamp(left);
  const b = comparableTimestamp(right);

  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Perform calendar arithmetic on a timezone-naive source timestamp without
 * converting it to browser-local or UTC display semantics. Fractional seconds
 * are retained up to the backend's six-digit precision.
 */
export function addSecondsNaive(timestamp: string, seconds: number): string {
  const parsed = parseTimestamp(timestamp);
  requireNaive(parsed, timestamp);
  if (!Number.isFinite(seconds)) throw new Error(`Invalid seconds value: ${seconds}`);

  const wholeSeconds = Math.trunc(seconds);
  const fractionalMicroseconds = Math.round((seconds - wholeSeconds) * 1_000_000);
  let microseconds = parsed.microseconds + fractionalMicroseconds;
  const carry = Math.floor(microseconds / 1_000_000);
  microseconds -= carry * 1_000_000;
  parsed.date.setUTCSeconds(parsed.date.getUTCSeconds() + wholeSeconds + carry);

  return formatNaive(
    parsed.date,
    microseconds,
    Math.max(parsed.precision, fractionalPrecision(seconds)),
  );
}

export function addMinutesNaive(timestamp: string, minutes: number): string {
  return addSecondsNaive(timestamp, minutes * 60);
}

/** Difference between two naive calendar timestamps, preserving microseconds. */
export function differenceNaiveMs(later: string, earlier: string): number {
  const laterValue = parseTimestamp(later);
  const earlierValue = parseTimestamp(earlier);
  requireNaive(laterValue, later);
  requireNaive(earlierValue, earlier);
  return laterValue.date.getTime()
    - earlierValue.date.getTime()
    + (laterValue.microseconds - earlierValue.microseconds) / 1000;
}

/**
 * Build an exclusive upper bound at the source timestamp precision. A second
 * precision timestamp advances by one second; a microsecond timestamp advances
 * by one microsecond. This includes the exact source timestamp without adding
 * an assumed physical observation duration.
 */
export function exclusiveUpperBound(timestamp: string): string {
  const parsed = parseTimestamp(timestamp);
  requireNaive(parsed, timestamp);
  const step = parsed.precision === 0 ? 1 : 1 / (10 ** parsed.precision);
  return addSecondsNaive(timestamp, step);
}

/** Calendar weekday helper for naive timestamps. */
export function naiveDayOfWeek(timestamp: string): number {
  const parsed = parseTimestamp(timestamp);
  requireNaive(parsed, timestamp);
  return parsed.date.getUTCDay();
}
