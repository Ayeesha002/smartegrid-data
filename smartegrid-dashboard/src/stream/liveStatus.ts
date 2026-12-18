import type { Reading } from "../types";
import type { SourceStatus } from "./sources";

export const TELEMETRY_STALE_AFTER_MS = 15_000;

export type TelemetryActivity = "receiving" | "waiting" | "idle" | "unavailable";

/** WebSocket connectivity is not equivalent to telemetry reception. */
export function telemetryActivity(
  sourceStatus: SourceStatus,
  lastReceivedAt: number | undefined,
  now = Date.now(),
  staleAfterMs = TELEMETRY_STALE_AFTER_MS,
): TelemetryActivity {
  if (sourceStatus !== "connected") {
    return lastReceivedAt === undefined ? "unavailable" : "idle";
  }
  if (lastReceivedAt === undefined) return "waiting";
  return now - lastReceivedAt <= staleAfterMs ? "receiving" : "idle";
}

export function mergeTelemetryMeterIds(
  current: string[],
  readings: Reading[],
): string[] {
  return [...new Set([...current, ...readings.map(reading => reading.meter_id)])].sort();
}
