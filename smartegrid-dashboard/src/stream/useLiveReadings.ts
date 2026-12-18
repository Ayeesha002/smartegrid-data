import { useEffect, useRef, useState } from "react";
import {
  fetchBoundedHistoricalReadings,
  fetchEnergySummary,
  fetchHealth,
  fetchLatestReadings,
  fetchMeters,
  isRequestCancelled,
  WS_URL,
} from "../api/client";
import type { EnergySummary, HealthResponse, Meter, Reading } from "../types";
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
import { historicalWindowsForLatest } from "./history";
import { comparableTimestamp } from "../utils/time";

const MODE = dataSourceMode(import.meta.env.VITE_DATA_SOURCE);
const HISTORY_HORIZON_HOURS = parseHistoryHorizonHours(import.meta.env.VITE_HISTORY_HORIZON_HOURS);
const HISTORY_HORIZON_MS = HISTORY_HORIZON_HOURS * 60 * 60 * 1000 || DEFAULT_HISTORY_HORIZON_MS;

export interface LiveReadingsState {
  mode: typeof MODE;
  history: HistoryByMeter;
  latest: Reading[];
  meters: Meter[];
  summary?: EnergySummary;
  health?: HealthResponse;
  status: SourceStatus;
  error?: string;
  paused: boolean;
  canControlReplay: boolean;
  combinedLatestPower: number;
  latestTimestamp?: string;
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
  const [health, setHealth] = useState<HealthResponse>();
  const [status, setStatus] = useState<SourceStatus>("starting");
  const [error, setError] = useState<string>();
  const [paused, setPaused] = useState(false);
  const sourceRef = useRef<ReadingSource>();
  const mountedRef = useRef(false);
  const syncRunRef = useRef(0);
  const syncControllerRef = useRef<AbortController>();
  const syncContextRef = useRef<SyncContext>();
  const summaryCoordinatorRef = useRef<SummaryRefreshCoordinator>();
  const recoveryBaselineRef = useRef<ObservedRange>();
  const recoveryFallbackRef = useRef(false);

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

  const clearBackendState = () => {
    summaryCoordinatorRef.current?.reset();
    setLatestByMeter({});
    setHistory({});
    setSummary(undefined);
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
    mountedRef.current = true;
    let cancelled = false;
    const source = MODE === "backend"
      ? new WebSocketSource(WS_URL)
      : new CsvReplaySource();

    sourceRef.current = source;
    const callbacks = {
      onReadings: (readings: Reading[]) => applyReadings(readings, "stream"),
      onStatus: (nextStatus: SourceStatus) => {
        if (!cancelled) {
          setStatus(nextStatus);
          setPaused(nextStatus === "paused");
        }
      },
      onConnected: (reconnected: boolean) => {
        if (!cancelled && reconnected) {
          recoveryBaselineRef.current = summaryCoordinatorRef.current?.getObservedRange();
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
  const latestSynchronized = latest.length > 0 && latest.every(reading => (
    comparableTimestamp(reading.timestamp) === comparableTimestamp(latestTimestamp ?? "")
  ));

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
    health,
    status,
    error,
    paused,
    canControlReplay: MODE === "csv",
    combinedLatestPower: latest.reduce((total, reading) => total + reading.power_w, 0),
    latestTimestamp,
    latestSynchronized,
    historyHorizonHours: HISTORY_HORIZON_HOURS,
    togglePause,
    setSpeed,
  };
}
