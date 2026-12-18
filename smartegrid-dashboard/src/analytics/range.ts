import type { Reading } from "../types";
import {
  extendObservedRange,
  summaryRequestRange,
  type SummaryRequestRange,
} from "../stream/summary";
import { compareTimestamps } from "../utils/time";

export type CommonCoverageStatus = "complete" | "incomplete" | "unknown";

export interface CommonAnalysisWindow extends SummaryRequestRange {
  meterIds: string[];
  synchronized: boolean;
  coverageStatus: CommonCoverageStatus;
  latestTimestamp: string;
}

/**
 * Build the one common range used by aggregate summary and multi-meter
 * Business Logic requests. Individual meter coverage is still reported by
 * the backend analysis response; this range never combines per-meter periods.
 */
export function commonAnalysisWindow(
  latest: Reading[],
  expectedMeterIds: string[],
  horizonMs: number,
): CommonAnalysisWindow | undefined {
  if (latest.length === 0) return undefined;

  const observed = extendObservedRange(undefined, latest, horizonMs);
  if (!observed) return undefined;
  const range = summaryRequestRange(observed);
  const latestByMeter = new Map(latest.map(reading => [reading.meter_id, reading]));
  const present = expectedMeterIds.filter(meterId => latestByMeter.has(meterId));
  const synchronized = present.length > 0 && present.length === expectedMeterIds.length
    && present.every(meterId => compareTimestamps(
      latestByMeter.get(meterId)!.timestamp,
      observed.latest,
    ) === 0);
  const intervals = present
    .map(meterId => latestByMeter.get(meterId)!.interval_seconds)
    .filter((value): value is number => value !== null && value !== undefined);
  const intervalMetadataComplete = present.length === expectedMeterIds.length
    && intervals.length === present.length
    && new Set(intervals).size === 1;

  let coverageStatus: CommonCoverageStatus = "complete";
  if (!intervalMetadataComplete) coverageStatus = "unknown";
  if (!synchronized) coverageStatus = "incomplete";

  return {
    ...range,
    meterIds: expectedMeterIds.length ? expectedMeterIds : present,
    synchronized,
    coverageStatus,
    latestTimestamp: observed.latest,
  };
}
