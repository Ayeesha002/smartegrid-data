import type { AnalysisRequest, AnalysisResponse } from "../types";

export interface AnalysisTimer {
  setInterval(callback: () => void, delayMs: number): unknown;
  clearInterval(handle: unknown): void;
}

const defaultTimer: AnalysisTimer = {
  setInterval: (callback, delayMs) => globalThis.setInterval(callback, delayMs),
  clearInterval: handle => globalThis.clearInterval(handle as number),
};

type AnalysisFetcher = (
  request: AnalysisRequest,
  signal: AbortSignal,
) => Promise<AnalysisResponse>;

interface ActiveRequest {
  controller: AbortController;
  generation: number;
  request: AnalysisRequest;
}

export interface AnalysisCoordinatorCallbacks {
  onStart: (request: AnalysisRequest) => void;
  onResult: (response: AnalysisResponse) => void;
  onError: (error: unknown) => void;
}

/**
 * Coalesces telemetry-triggered analysis work into one cancellable request at
 * a time. A queued request replaces older queued input and stale responses do
 * not update the presentation state.
 */
export class BusinessAnalysisCoordinator {
  private timerHandle?: unknown;
  private active?: ActiveRequest;
  private pending?: AnalysisRequest;
  private generation = 0;
  private stopped = false;

  constructor(
    private readonly fetchAnalysis: AnalysisFetcher,
    private readonly callbacks: AnalysisCoordinatorCallbacks,
    private readonly timer: AnalysisTimer = defaultTimer,
    private readonly refreshMs = 5_000,
  ) {}

  start(): void {
    if (this.stopped || this.timerHandle !== undefined) return;
    this.timerHandle = this.timer.setInterval(() => {
      void this.refresh();
    }, this.refreshMs);
  }

  queue(request: AnalysisRequest): void {
    if (this.stopped) return;
    this.pending = request;
  }

  async refreshNow(): Promise<void> {
    if (this.stopped) return;
    if (this.active) {
      this.active.controller.abort();
      return;
    }
    await this.refresh();
  }

  async refresh(): Promise<void> {
    if (this.stopped || this.active || !this.pending) return;

    const request = this.pending;
    this.pending = undefined;
    const active: ActiveRequest = {
      controller: new AbortController(),
      generation: ++this.generation,
      request,
    };
    this.active = active;
    this.callbacks.onStart(request);

    try {
      const response = await this.fetchAnalysis(request, active.controller.signal);
      if (
        this.stopped
        || active.controller.signal.aborted
        || this.active !== active
        || active.generation !== this.generation
        || this.pending !== undefined
      ) return;
      this.callbacks.onResult(response);
    } catch (error) {
      if (!active.controller.signal.aborted && !this.stopped && this.active === active) {
        this.callbacks.onError(error);
      }
    } finally {
      if (this.active === active) this.active = undefined;
      if (!this.stopped && this.pending) void this.refresh();
    }
  }

  reset(): void {
    if (this.stopped) return;
    this.generation += 1;
    this.active?.controller.abort();
    this.active = undefined;
    this.pending = undefined;
  }

  stop(): void {
    this.stopped = true;
    this.generation += 1;
    this.timer.clearInterval(this.timerHandle);
    this.timerHandle = undefined;
    this.active?.controller.abort();
    this.active = undefined;
    this.pending = undefined;
  }
}
