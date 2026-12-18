import { parseBackendReading, ApiProtocolError } from "../api/validation";
import type { Reading, TelemetryUpdatedEvent } from "../types";

function objectValue(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiProtocolError("WebSocket event must be an object");
  }

  return value as Record<string, unknown>;
}

export function parseTelemetryEvent(value: unknown): TelemetryUpdatedEvent {
  const event = objectValue(value);

  if (event.type !== "telemetry.updated") {
    throw new ApiProtocolError("Unsupported WebSocket event type");
  }

  if (event.version !== "1.0") {
    throw new ApiProtocolError("Unsupported WebSocket event version");
  }

  if (!Array.isArray(event.data) || event.data.length === 0) {
    throw new ApiProtocolError("WebSocket event data must contain readings");
  }

  return {
    type: "telemetry.updated",
    version: "1.0",
    data: event.data.map(parseBackendReading),
  };
}

export function parseTelemetryMessage(message: string): Reading[] {
  let value: unknown;

  try {
    value = JSON.parse(message);
  } catch {
    throw new ApiProtocolError("WebSocket message is not valid JSON");
  }

  return parseTelemetryEvent(value).data;
}
