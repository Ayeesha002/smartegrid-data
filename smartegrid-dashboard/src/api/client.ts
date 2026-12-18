import {
  parseEnergySummary,
  parseAnalysisResponse,
  parseHealthResponse,
  parseLatestReadingsResponse,
  parseMeter,
  parseMeterListResponse,
  parseReadingsResponse,
} from "./validation";
import type {
  EnergySummary,
  AnalysisRequest,
  AnalysisResponse,
  HealthResponse,
  LatestReadingsResponse,
  Meter,
  MeterListResponse,
  Reading,
  ReadingsResponse,
} from "../types";
import { apiTimestamp } from "../utils/time";
import { reportFilename, reportRequestBody, type ReportFormat, type ReportRequest } from "./reports";
import { analysisRequestBody, validateAnalysisRequest } from "./analysis";
import {
  collectBoundedPages,
  type HistoricalPaginationOptions,
} from "./pagination";

export {
  DEFAULT_HISTORICAL_MAX_PAGES,
  DEFAULT_HISTORICAL_MAX_READINGS,
  DEFAULT_HISTORICAL_PAGE_SIZE,
} from "./pagination";
export type { HistoricalPaginationOptions } from "./pagination";
export { validateAnalysisRequest } from "./analysis";
export { reportFilename, reportRequestBody } from "./reports";
export type { ReportFormat, ReportRequest } from "./reports";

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

interface RequestOptions {
  method?: "GET" | "POST";
  body?: unknown;
}

async function requestJson<T>(
  url: string,
  parser: Parser<T>,
  signal?: AbortSignal,
  options: RequestOptions = {},
): Promise<T> {
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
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
  return fetchBoundedHistoricalReadings(query, signal);
}

/**
 * Fetch a bounded, filtered history window. A full page at the configured
 * safety limit is treated as incomplete rather than silently being presented
 * as a complete history.
 */
export async function fetchBoundedHistoricalReadings(
  query: Omit<HistoricalQuery, "limit" | "offset"> = {},
  signal?: AbortSignal,
  options: HistoricalPaginationOptions = {},
): Promise<Reading[]> {
  return collectBoundedPages(
    (offset, limit) => fetchHistoricalReadings({ ...query, limit, offset }, signal),
    options,
  );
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

export async function fetchBusinessAnalysis(
  request: AnalysisRequest,
  signal?: AbortSignal,
): Promise<AnalysisResponse> {
  validateAnalysisRequest(request);
  return requestJson(
    `${API_BASE_URL}/analysis`,
    parseAnalysisResponse,
    signal,
    { method: "POST", body: analysisRequestBody(request) },
  );
}

export interface ReportDownload {
  blob: Blob;
  filename: string;
  contentType: string;
}

export async function fetchReport(
  request: ReportRequest,
  signal?: AbortSignal,
): Promise<ReportDownload> {
  const body = reportRequestBody(request);
  const response = await fetch(`${API_BASE_URL}/reports`, {
    method: "POST",
    headers: {
      Accept: body.format === "pdf" ? "application/pdf" : "text/csv",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const text = await response.text();
    let detail: unknown = text;
    try { detail = text ? JSON.parse(text) : undefined; } catch { /* preserve text */ }
    throw new ApiError(`SmartEGrid report request failed: ${response.status}`, response.status, detail);
  }
  return {
    blob: await response.blob(),
    filename: reportFilename(response.headers.get("Content-Disposition"), `smartegrid-report.${body.format}`),
    contentType: response.headers.get("Content-Type") ?? "application/octet-stream",
  };
}

