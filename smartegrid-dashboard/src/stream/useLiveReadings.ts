import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  fetchBoundedHistoricalReadings,
  fetchBusinessAnalysis,
  fetchEnergySummary,
  fetchHealth,
  fetchLatestReadings,
  fetchMeters,
  isRequestCancelled,
  WS_URL,
} from "../api/client";
import type {
  AIAnalysisMode,
  AnalysisRequest,
  AnalysisResponse,
  EnergySummary,
  HealthResponse,
  Meter,
  Reading,
} from "../types";
import type { AnalyticsViewState } from "../analytics/presentation";
import { BusinessAnalysisCoordinator } from "../analytics/coordinator";
import { commonAnalysisWindow } from "../analytics/range";
import { CsvReplaySource, WebSocketSource, type ReadingSource, type SourceStatus } from "./sources";
import { dataSourceMode } from "./mode";
import {
  DEFAULT_HISTORY_HORIZON_MS,
  mergeHistory,
  mergeLatest,
  parseHistoryHorizonHours,
  type HistoryByMeter,
  type LatestByMeter,
} from "./state";
import {
  backendSnapshotRequiresReset,
  SummaryRefreshCoordinator,
  type ObservedRange,
} from "./summary";
import {
  historicalWindowForLatest,
  historicalWindowsForLatest,
  physicalCoverageForWindow,
  type PhysicalCoverage,
} from "./history";
import { comparableTimestamp } from "../utils/time";
import { mergeTelemetryMeterIds } from "./liveStatus";

const MODE = dataSourceMode(import.meta.env.VITE_DATA_SOURCE);
const HISTORY_HORIZON_HOURS = parseHistoryHorizonHours(import.meta.env.VITE_HISTORY_HORIZON_HOURS);
const HISTORY_HORIZON_MS = HISTORY_HORIZON_HOURS * 60 * 60 * 1000 || DEFAULT_HISTORY_HORIZON_MS;
const ANALYSIS_REFRESH_MS = parsePositiveInteger(import.meta.env.VITE_ANALYSIS_REFRESH_MS, 5_000);
const ANALYSIS_INTERVAL_SECONDS = parsePositiveInteger(import.meta.env.VITE_ANALYSIS_INTERVAL_SECONDS, 900);
const AI_ANALYSIS_DEFAULT_HORIZON_HOURS = Math.min(
  parsePositiveInteger(import.meta.env.VITE_AI_ANALYSIS_HORIZON_HOURS, 168),
  168,
);
const ANALYSIS_INCOMPLETE_POLICY = import.meta.env.VITE_ANALYSIS_INCOMPLETE_WINDOW_POLICY === "include_partial"
  ? "include_partial"
  : "exclude";

function parsePositiveInteger(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export interface LiveReadingsState {
  mode: typeof MODE;
  history: HistoryByMeter;
  latest: Reading[];
  meters: Meter[];
  summary?: EnergySummary;
  analysis: AnalyticsViewState<AnalysisResponse>;
  aiAnalysis: AnalyticsViewState<AnalysisResponse>;
  historyCoverage: Record<string, PhysicalCoverage>;
  refreshAnalysis: () => void;
  requestAIAnalysis: (mode: AIAnalysisMode, horizonHours: number) => void;
  aiAnalysisDefaultHorizonHours: number;
  health?: HealthResponse;
  status: SourceStatus;
  error?: string;
  paused: boolean;
  canControlReplay: boolean;
  combinedLatestPower: number;
  latestTimestamp?: string;
  latestTelemetryTimestamp?: string;
  lastTelemetryReceivedAt?: number;
  telemetryMeterIds: string[];
  latestSynchronized: boolean;
  historyHorizonHours: number;
  togglePause: () => void;
  setSpeed: (ms: number) => void;
}

interface SyncContext {
  run: number;
  recovery: boolean;
  streamReadings: Reading[];
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body as { detail?: unknown } | undefined;
    const detail = body?.detail;
    if (typeof detail === "string") return `SmartEGrid request failed (${error.status}): ${detail}`;
    if (detail && typeof detail === "object" && "message" in detail && typeof detail.message === "string") {
      return `SmartEGrid request failed (${error.status}): ${detail.message}`;
    }
    return `SmartEGrid request failed (${error.status})`;
  }
  return error instanceof Error ? error.message : "Unable to read SmartEGrid data.";
}

function shouldResetBackendState(
  current: ObservedRange | undefined,
  restReadings: Reading[],
  recovery: boolean,
): boolean {
  return recovery && backendSnapshotRequiresReset(current, restReadings);
}

async function fetchHistoryForLatest(
  latest: Reading[],
  horizonHours: number,
  signal: AbortSignal,
): Promise<Reading[]> {
  const windows = await Promise.all(historicalWindowsForLatest(latest, horizonHours).map(window => (
    fetchBoundedHistoricalReadings(window, signal)
  )));
  return windows.flat();
}

export function useLiveReadings(): LiveReadingsState {
  const [history, setHistory] = useState<HistoryByMeter>({});
  const [latestByMeter, setLatestByMeter] = useState<LatestByMeter>({});
  const [meters, setMeters] = useState<Meter[]>([]);
  const [summary, setSummary] = useState<EnergySummary>();
  const [analysis, setAnalysis] = useState<AnalyticsViewState<AnalysisResponse>>({
    status: "empty",
    detail: "Waiting for synchronized telemetry.",
  });
  const [aiAnalysis, setAIAnalysis] = useState<AnalyticsViewState<AnalysisResponse>>({
    status: "empty",
    detail: "AI analysis has not been requested.",
  });
  const [health, setHealth] = useState<HealthResponse>();
  const [status, setStatus] = useState<SourceStatus>("starting");
  const [error, setError] = useState<string>();
  const [paused, setPaused] = useState(false);
  const [latestTelemetryTimestamp, setLatestTelemetryTimestamp] = useState<string>();
  const [lastTelemetryReceivedAt, setLastTelemetryReceivedAt] = useState<number>();
  const [telemetryMeterIds, setTelemetryMeterIds] = useState<string[]>([]);
  const sourceRef = useRef<ReadingSource>();
  const mountedRef = useRef(false);
  const syncRunRef = useRef(0);
  const syncControllerRef = useRef<AbortController>();
  const syncContextRef = useRef<SyncContext>();
  const summaryCoordinatorRef = useRef<SummaryRefreshCoordinator>();
  const analysisCoordinatorRef = useRef<BusinessAnalysisCoordinator>();
  const aiAnalysisCoordinatorRef = useRef<BusinessAnalysisCoordinator>();
  const latestByMeterRef = useRef<LatestByMeter>({});
  const metersRef = useRef<Meter[]>([]);
  const analysisInitializedRef = useRef(false);
  const recoveryBaselineRef = useRef<ObservedRange>();
  const recoveryFallbackRef = useRef(false);

  const buildAnalysisRequest = (
    horizonMs = HISTORY_HORIZON_MS,
    aiMode?: AIAnalysisMode,
  ): AnalysisRequest | undefined => {
    const latest = Object.values(latestByMeterRef.current);
    const expectedMeterIds = metersRef.current.map(meter => meter.meter_id);
    const window = commonAnalysisWindow(latest, expectedMeterIds, horizonMs);
    if (!window) return undefined;
    return {
      meter_ids: window.meterIds,
      start: window.start,
      end: window.end,
      aggregation_interval_seconds: aiMode ? 3600 : ANALYSIS_INTERVAL_SECONDS,
      incomplete_window_policy: ANALYSIS_INCOMPLETE_POLICY,
      analysis_mode: "business_logic",
      ai_analysis_mode: aiMode ?? undefined,
    };
  };

  const queueAnalysis = (immediate = false): void => {
    const request = buildAnalysisRequest();
    if (!request) return;
    analysisCoordinatorRef.current?.queue(request);
    if (immediate) void analysisCoordinatorRef.current?.refreshNow();
  };

  const refreshAnalysis = (): void => queueAnalysis(true);

  const requestAIAnalysis = (mode: AIAnalysisMode, horizonHours: number): void => {
    if (MODE !== "backend") return;
    if (!Number.isFinite(horizonHours) || horizonHours <= 0 || horizonHours > 168) {
      setAIAnalysis({
        status: "error",
        detail: "AI analysis periods must be between 1 and 168 hours.",
      });
      return;
    }
    const request = buildAnalysisRequest(horizonHours * 60 * 60 * 1000, mode);
    if (!request) {
      setAIAnalysis({ status: "empty", detail: "Waiting for synchronized telemetry." });
      return;
    }
    aiAnalysisCoordinatorRef.current?.queue(request);
    void aiAnalysisCoordinatorRef.current?.refreshNow();
  };

  const applyReadings = (readings: Reading[], source: "stream" | "rest" = "stream") => {
    if (!mountedRef.current || readings.length === 0) return;
    if (source === "stream" && syncContextRef.current?.recovery) {
      syncContextRef.current.streamReadings.push(...readings);
    }
    if (
      source === "stream"
      && recoveryFallbackRef.current
      && backendSnapshotRequiresReset(recoveryBaselineRef.current, readings)
    ) {
      clearBackendState();
      recoveryFallbackRef.current = false;
      recoveryBaselineRef.current = undefined;
    }
    summaryCoordinatorRef.current?.observe(readings);
    setLatestByMeter(current => mergeLatest(current, readings));
    setHistory(current => mergeHistory(current, readings, { horizonMs: HISTORY_HORIZON_MS }));
  };

  const observeLiveTelemetry = (readings: Reading[]) => {
    if (MODE !== "backend" || readings.length === 0) return;
    setLastTelemetryReceivedAt(Date.now());
    setTelemetryMeterIds(current => mergeTelemetryMeterIds(current, readings));
    setLatestTelemetryTimestamp(current => readings.reduce((latestValue, reading) => (
      !latestValue || comparableTimestamp(reading.timestamp) > comparableTimestamp(latestValue)
        ? reading.timestamp
        : latestValue
    ), current));
  };

  const clearBackendState = () => {
    summaryCoordinatorRef.current?.reset();
    analysisCoordinatorRef.current?.reset();
    aiAnalysisCoordinatorRef.current?.reset();
    setLatestByMeter({});
    setHistory({});
    setSummary(undefined);
    setAnalysis({ status: "empty", detail: "Waiting for synchronized telemetry." });
    setAIAnalysis({ status: "empty", detail: "AI analysis has not been requested." });
  };

  const syncFromRest = async (recovery = false) => {
    if (MODE !== "backend" || !mountedRef.current) return;

    syncControllerRef.current?.abort();
    const controller = new AbortController();
    syncControllerRef.current = controller;
    const run = ++syncRunRef.current;
    if (recovery && !recoveryBaselineRef.current) {
      recoveryBaselineRef.current = summaryCoordinatorRef.current?.getObservedRange();
    }
    const context: SyncContext = { run, recovery, streamReadings: [] };
    syncContextRef.current = context;
    setError(undefined);

    const [healthResult, metersResult, latestResult] = await Promise.allSettled([
      fetchHealth(controller.signal),
      fetchMeters(controller.signal),
      fetchLatestReadings(controller.signal),
    ]);

    let historyResult: PromiseSettledResult<Reading[]> | undefined;
    if (latestResult.status === "fulfilled") {
      historyResult = (await Promise.allSettled([
        fetchHistoryForLatest(latestResult.value.data, HISTORY_HORIZON_HOURS, controller.signal),
      ]))[0];
    }

    if (
      !mountedRef.current
      || run !== syncRunRef.current
      || controller.signal.aborted
      || syncContextRef.current !== context
    ) return;

    const failures: string[] = [];
    if (healthResult.status === "fulfilled") setHealth(healthResult.value);
    else if (!isRequestCancelled(healthResult.reason)) failures.push(errorMessage(healthResult.reason));

    if (metersResult.status === "fulfilled") setMeters(metersResult.value.data);
    else if (!isRequestCancelled(metersResult.reason)) failures.push(errorMessage(metersResult.reason));

    const restLatest = latestResult.status === "fulfilled" ? latestResult.value.data : [];
    const restHistory = historyResult?.status === "fulfilled" ? historyResult.value : [];
    const restSnapshotComplete = latestResult.status === "fulfilled" && historyResult?.status === "fulfilled";
    const reset = restSnapshotComplete && shouldResetBackendState(
      summaryCoordinatorRef.current?.getObservedRange(),
      [...restLatest, ...restHistory],
      recovery,
    );

    if (reset) clearBackendState();
    if (latestResult.status === "fulfilled") applyReadings(restLatest, "rest");
    else if (!isRequestCancelled(latestResult.reason)) failures.push(errorMessage(latestResult.reason));
    if (historyResult?.status === "fulfilled") applyReadings(restHistory, "rest");
    else if (historyResult?.status === "rejected" && !isRequestCancelled(historyResult.reason)) {
      failures.push(errorMessage(historyResult.reason));
    }

    // If the backend restarted while the recovery request was in flight, keep
    // telemetry events received during that request after clearing old state.
    if (reset && context.streamReadings.length) {
      applyReadings(context.streamReadings, "rest");
    }

    if (recovery) {
      if (restSnapshotComplete) {
        recoveryFallbackRef.current = false;
        recoveryBaselineRef.current = undefined;
      } else {
        recoveryFallbackRef.current = true;
        if (
          backendSnapshotRequiresReset(recoveryBaselineRef.current, context.streamReadings)
        ) {
          clearBackendState();
          applyReadings(context.streamReadings, "rest");
          recoveryFallbackRef.current = false;
          recoveryBaselineRef.current = undefined;
        }
      }
    }

    void summaryCoordinatorRef.current?.refresh();
    if (failures.length) setError([...new Set(failures)].slice(0, 2).join(" "));
    if (syncContextRef.current === context) syncContextRef.current = undefined;
  };

  useEffect(() => {
    latestByMeterRef.current = latestByMeter;
    metersRef.current = meters;
  }, [latestByMeter, meters]);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    const source = MODE === "backend"
      ? new WebSocketSource(WS_URL)
      : new CsvReplaySource();

    sourceRef.current = source;
    if (MODE === "backend") {
      const coordinator = new BusinessAnalysisCoordinator(
        (request, signal) => fetchBusinessAnalysis(request, signal),
        {
          onStart: () => {
            if (!cancelled) setAnalysis({ status: "loading" });
          },
          onResult: response => {
            if (!cancelled) setAnalysis({ status: "available", data: response });
          },
          onError: analysisError => {
            if (!cancelled && !isRequestCancelled(analysisError)) {
              setAnalysis({ status: "error", detail: errorMessage(analysisError) });
            }
          },
        },
        undefined,
        ANALYSIS_REFRESH_MS,
      );
      analysisCoordinatorRef.current = coordinator;
      coordinator.start();
      const aiCoordinator = new BusinessAnalysisCoordinator(
        (request, signal) => fetchBusinessAnalysis(request, signal),
        {
          onStart: () => {
            if (!cancelled) setAIAnalysis({ status: "loading" });
          },
          onResult: response => {
            if (!cancelled) setAIAnalysis({ status: "available", data: response });
          },
          onError: analysisError => {
            if (!cancelled && !isRequestCancelled(analysisError)) {
              setAIAnalysis({ status: "error", detail: errorMessage(analysisError) });
            }
          },
        },
      );
      aiAnalysisCoordinatorRef.current = aiCoordinator;
    }
    const callbacks = {
      onReadings: (readings: Reading[]) => {
        observeLiveTelemetry(readings);
        applyReadings(readings, "stream");
      },
      onStatus: (nextStatus: SourceStatus) => {
        if (!cancelled) {
          setStatus(nextStatus);
          setPaused(nextStatus === "paused");
        }
      },
      onConnected: (reconnected: boolean) => {
        if (!cancelled && reconnected) {
          // A demo restart can restore the exact same historical snapshot.
          // Reset all in-memory state before recovery so old analyses and
          // live-session counters cannot bleed into the new run.
          clearBackendState();
          setLatestTelemetryTimestamp(undefined);
          setLastTelemetryReceivedAt(undefined);
          setTelemetryMeterIds([]);
          recoveryBaselineRef.current = undefined;
          recoveryFallbackRef.current = false;
          void syncFromRest(true);
        }
      },
      onError: (sourceError: unknown) => {
        if (!cancelled) setError(errorMessage(sourceError));
      },
    };

    if (MODE === "backend") {
      const coordinator = new SummaryRefreshCoordinator(
        (start, end, signal) => fetchEnergySummary(start, end, undefined, signal),
        nextSummary => {
          if (!cancelled) setSummary(nextSummary);
        },
        summaryError => {
          if (!cancelled) setError(errorMessage(summaryError));
        },
        undefined,
        HISTORY_HORIZON_MS,
      );
      summaryCoordinatorRef.current = coordinator;
      coordinator.start();
      source.start(callbacks);
      void syncFromRest(false);
    } else {
      void (async () => {
        try {
          await (source as CsvReplaySource).init();
          if (!cancelled) source.start(callbacks);
        } catch (sourceError) {
          if (!cancelled) {
            setStatus("stopped");
            setError(errorMessage(sourceError));
          }
        }
      })();
    }

    return () => {
      cancelled = true;
      mountedRef.current = false;
      syncRunRef.current += 1;
      syncContextRef.current = undefined;
      syncControllerRef.current?.abort();
      summaryCoordinatorRef.current?.stop();
      summaryCoordinatorRef.current = undefined;
      analysisCoordinatorRef.current?.stop();
      analysisCoordinatorRef.current = undefined;
      aiAnalysisCoordinatorRef.current?.stop();
      aiAnalysisCoordinatorRef.current = undefined;
      analysisInitializedRef.current = false;
      recoveryBaselineRef.current = undefined;
      recoveryFallbackRef.current = false;
      source.stop();
      sourceRef.current = undefined;
    };
  }, []);

  const latest = Object.values(latestByMeter).sort((left, right) => left.meter_id.localeCompare(right.meter_id));
  const latestTimestamp = latest.length
    ? latest.reduce((latestValue, reading) => (
      !latestValue || comparableTimestamp(reading.timestamp) > comparableTimestamp(latestValue) ? reading.timestamp : latestValue
    ), "")
    : undefined;
  const expectedMeterIds = meters.length
    ? meters.map(meter => meter.meter_id)
    : latest.map(reading => reading.meter_id);
  const latestSynchronized = latest.length > 0
    && latest.length === expectedMeterIds.length
    && expectedMeterIds.every(meterId => latest.some(reading => reading.meter_id === meterId))
    && latest.every(reading => (
    comparableTimestamp(reading.timestamp) === comparableTimestamp(latestTimestamp ?? "")
  ));

  useEffect(() => {
    if (MODE !== "backend" || latest.length === 0) return;
    const immediate = !analysisInitializedRef.current;
    analysisInitializedRef.current = true;
    queueAnalysis(immediate);
  }, [latestTimestamp, latest.length, meters.length]);

  const historyCoverage = Object.fromEntries(latest.map(reading => {
    const window = historicalWindowForLatest(reading, HISTORY_HORIZON_HOURS);
    return [reading.meter_id, physicalCoverageForWindow(history[reading.meter_id] ?? [], window)];
  }));

  const togglePause = () => {
    const source = sourceRef.current;
    if (!source) return;
    if (paused) source.resume?.();
    else source.pause?.();
    setPaused(!paused);
  };

  const setSpeed = (ms: number) => {
    sourceRef.current?.setSpeed?.(ms);
    if (paused) sourceRef.current?.resume?.();
    setPaused(false);
  };

  return {
    mode: MODE,
    history,
    latest,
    meters,
    summary,
    analysis,
    aiAnalysis,
    historyCoverage,
    refreshAnalysis,
    requestAIAnalysis,
    aiAnalysisDefaultHorizonHours: AI_ANALYSIS_DEFAULT_HORIZON_HOURS,
    health,
    status,
    error,
    paused,
    canControlReplay: MODE === "csv",
    combinedLatestPower: latest.reduce((total, reading) => total + reading.power_w, 0),
    latestTimestamp,
    latestTelemetryTimestamp,
    lastTelemetryReceivedAt,
    telemetryMeterIds,
    latestSynchronized,
    historyHorizonHours: HISTORY_HORIZON_HOURS,
    togglePause,
    setSpeed,
  };
}
