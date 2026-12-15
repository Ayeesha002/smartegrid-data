import {
  parseEnergySummary,
  parseHealthResponse,
  parseLatestReadingsResponse,
  parseMeter,
  parseMeterListResponse,
  parseReadingsResponse,
} from "./validation";
import type {
  EnergySummary,
  HealthResponse,
  LatestReadingsResponse,
  Meter,
  MeterListResponse,
  Reading,
  ReadingsResponse,
} from "../types";
import { apiTimestamp } from "../utils/time";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1"
).replace(/\/$/, "");

export const WS_URL = (
  import.meta.env.VITE_WS_URL ?? "ws://localhost:8000/ws/live"
).replace(/\/$/, "");

const HEALTH_URL = API_BASE_URL.replace(/\/api\/v1$/i, "") + "/health";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Parser<T> = (value: unknown) => T;

function isAbortError(error: unknown): boolean {
  return (typeof DOMException !== "undefined" && error instanceof DOMException && error.name === "AbortError")
    || (error instanceof Error && error.name === "AbortError");
}

export function isRequestCancelled(error: unknown): boolean {
  return isAbortError(error);
}

async function requestJson<T>(url: string, parser: Parser<T>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal,
  });

  const text = await response.text();
  let body: unknown;

  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }

  if (!response.ok) {
    throw new ApiError(`SmartEGrid request failed: ${response.status}`, response.status, body);
  }

  try {
    return parser(body);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid response";
    throw new ApiError(`Invalid SmartEGrid response: ${message}`, response.status, body);
  }
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson(HEALTH_URL, parseHealthResponse, signal);
}

export async function fetchMeters(signal?: AbortSignal): Promise<MeterListResponse> {
  return requestJson(`${API_BASE_URL}/meters`, parseMeterListResponse, signal);
}

export async function fetchMeter(meterId: string, signal?: AbortSignal): Promise<Meter> {
  return requestJson(`${API_BASE_URL}/meters/${encodeURIComponent(meterId)}`, parseMeter, signal);
}

export async function fetchLatestReadings(signal?: AbortSignal): Promise<LatestReadingsResponse> {
  return requestJson(`${API_BASE_URL}/meters/latest`, parseLatestReadingsResponse, signal);
}

export interface HistoricalQuery {
  meterId?: string;
  start?: string;
  end?: string;
  limit?: number;
  offset?: number;
}

function queryString(query: HistoricalQuery): string {
  const params = new URLSearchParams();
  if (query.meterId) params.set("meter_id", query.meterId);
  if (query.start) params.set("start", apiTimestamp(query.start));
  if (query.end) params.set("end", apiTimestamp(query.end));
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.offset !== undefined) params.set("offset", String(query.offset));
  const value = params.toString();
  return value ? `?${value}` : "";
}

export async function fetchHistoricalReadings(
  query: HistoricalQuery = {},
  signal?: AbortSignal,
): Promise<ReadingsResponse> {
  return requestJson(
    `${API_BASE_URL}/readings${queryString(query)}`,
    parseReadingsResponse,
    signal,
  );
}

export async function fetchAllHistoricalReadings(
  query: Omit<HistoricalQuery, "limit" | "offset"> = {},
  signal?: AbortSignal,
): Promise<Reading[]> {
  const readings: Reading[] = [];
  const limit = 1000;
  let offset = 0;
  let pageNumber = 0;

  while (true) {
    const page = await fetchHistoricalReadings({ ...query, limit, offset }, signal);
    readings.push(...page.data);

    if (page.data.length < page.limit) return readings;

    offset += page.limit;
    pageNumber += 1;
    if (pageNumber > 1000) throw new Error("Historical reading pagination exceeded the safety limit");
  }
}

export async function fetchEnergySummary(
  start: string,
  end: string,
  meterId?: string,
  signal?: AbortSignal,
): Promise<EnergySummary> {
  const params = new URLSearchParams({
    start: apiTimestamp(start),
    end: apiTimestamp(end),
  });
  if (meterId) params.set("meter_id", meterId);

  return requestJson(
    `${API_BASE_URL}/summary?${params.toString()}`,
    parseEnergySummary,
    signal,
  );
}

