import { apiTimestamp, compareTimestamps, isNaiveTimestamp } from "../utils/time";

export type ReportFormat = "pdf" | "csv";

export interface ReportRequest {
  meter_ids: string[];
  start: string;
  end: string;
  format: ReportFormat;
}

/** Validate and preserve the backend's explicit report request contract. */
export function reportRequestBody(request: ReportRequest): ReportRequest {
  if (request.meter_ids.length < 1 || request.meter_ids.length > 10) {
    throw new Error("Reports support between 1 and 10 meters.");
  }
  if (new Set(request.meter_ids).size !== request.meter_ids.length || request.meter_ids.some(id => !id.trim())) {
    throw new Error("Report meter IDs must be distinct, non-empty values.");
  }
  if (!isNaiveTimestamp(request.start) || !isNaiveTimestamp(request.end)) {
    throw new Error("Report timestamps must be timezone-naive.");
  }
  if (compareTimestamps(request.start, request.end) >= 0) {
    throw new Error("Report end must be after report start.");
  }
  if (request.format !== "pdf" && request.format !== "csv") {
    throw new Error("Report format must be pdf or csv.");
  }
  return {
    meter_ids: [...request.meter_ids],
    start: apiTimestamp(request.start),
    end: apiTimestamp(request.end),
    format: request.format,
  };
}

/** Extract the server-provided attachment filename, with a safe fallback. */
export function reportFilename(contentDisposition: string | null, fallback: string): string {
  if (!contentDisposition) return fallback;
  const encoded = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = contentDisposition.match(/filename\s*=\s*"?([^";]+)"?/i)?.[1];
  const candidate = encoded ? decodeFilename(encoded) : plain;
  return candidate?.replace(/[\\/]/g, "_") || fallback;
}

function decodeFilename(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}
