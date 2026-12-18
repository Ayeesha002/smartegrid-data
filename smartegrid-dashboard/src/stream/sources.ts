import { loadCsv } from "../data/loadCsv";
import { parseTelemetryMessage } from "./protocol";
import { reconnectDelay } from "./reconnect";
import type { Reading } from "../types";

export type SourceStatus =
  | "starting"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "demo"
  | "paused"
  | "stopped";

export interface SourceCallbacks {
  onReadings: (readings: Reading[]) => void;
  onStatus: (status: SourceStatus) => void;
  onConnected?: (reconnected: boolean) => void;
  onError?: (error: unknown) => void;
}

export interface ReadingSource {
  start(callbacks: SourceCallbacks): void;
  stop(): void;
  pause?(): void;
  resume?(): void;
  setSpeed?(ms: number): void;
}

// Virtual smart meters: replays the 7-day CSV as if it were live.
export class CsvReplaySource implements ReadingSource {
  private timer?: number;
  private i = 0;
  private ms = 1000;
  private batches: Reading[][] = [];
  private callbacks?: SourceCallbacks;
  private paused = false;
  private stopped = false;

  async init(): Promise<this> {
    const rows = await loadCsv<Reading>("energy_readings_7d.csv");
    const byTimestamp = new Map<string, Reading[]>();

    rows.forEach(reading => {
      const batch = byTimestamp.get(reading.timestamp) ?? [];
      batch.push(reading);
      byTimestamp.set(reading.timestamp, batch);
    });

    this.batches = [...byTimestamp.keys()]
      .sort()
      .map(timestamp => byTimestamp.get(timestamp) ?? []);
    return this;
  }

  start(callbacks: SourceCallbacks): void {
    this.callbacks = callbacks;
    this.stopped = false;
    this.paused = false;
    this.callbacks.onStatus("demo");
    this.loop();
  }

  private loop(): void {
    window.clearInterval(this.timer);
    if (this.stopped || this.paused || this.batches.length === 0) return;

    this.timer = window.setInterval(() => {
      const batch = this.batches[this.i];
      if (batch) this.callbacks?.onReadings(batch);
      this.i = (this.i + 1) % this.batches.length;
    }, this.ms);
  }

  pause(): void {
    this.paused = true;
    window.clearInterval(this.timer);
    this.callbacks?.onStatus("paused");
  }

  resume(): void {
    if (this.stopped) return;
    this.paused = false;
    this.callbacks?.onStatus("demo");
    this.loop();
  }

  setSpeed(ms: number): void {
    this.ms = ms;
    if (!this.paused && !this.stopped) this.loop();
  }

  stop(): void {
    this.stopped = true;
    window.clearInterval(this.timer);
  }
}

// The backend sends { type, version, data } telemetry envelopes.
export class WebSocketSource implements ReadingSource {
  private ws?: WebSocket;
  private reconnectTimer?: number;
  private callbacks?: SourceCallbacks;
  private stopped = false;
  private paused = false;
  private reconnectAttempt = 0;
  private hasConnected = false;

  constructor(private readonly url: string) {}

  start(callbacks: SourceCallbacks): void {
    this.callbacks = callbacks;
    this.stopped = false;
    this.paused = false;
    this.reconnectAttempt = 0;
    this.hasConnected = false;
    this.connect();
  }

  private connect(): void {
    if (this.stopped || this.paused) return;
    this.callbacks?.onStatus(this.reconnectAttempt ? "reconnecting" : "connecting");

    try {
      const socket = new WebSocket(this.url);
      this.ws = socket;
      socket.onopen = () => {
        if (this.ws !== socket || this.stopped || this.paused) return;
        const reconnected = this.hasConnected;
        this.hasConnected = true;
        this.reconnectAttempt = 0;
        this.callbacks?.onStatus("connected");
        this.callbacks?.onConnected?.(reconnected);
      };
      socket.onmessage = event => {
        if (this.ws !== socket) return;
        try {
          this.callbacks?.onReadings(parseTelemetryMessage(String(event.data)));
        } catch (error) {
          this.callbacks?.onError?.(error);
        }
      };
      socket.onerror = error => {
        if (this.ws === socket) this.callbacks?.onError?.(error);
      };
      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = undefined;
        if (this.stopped || this.paused) return;
        this.scheduleReconnect();
      };
    } catch (error) {
      this.callbacks?.onError?.(error);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.paused || this.reconnectTimer !== undefined) return;
    const delay = reconnectDelay(this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.callbacks?.onStatus("reconnecting");
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = undefined;
      this.connect();
    }, delay);
  }

  pause(): void {
    if (this.stopped) return;
    this.paused = true;
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.ws?.close();
    this.ws = undefined;
    this.callbacks?.onStatus("paused");
  }

  resume(): void {
    if (this.stopped) return;
    this.paused = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.ws?.close();
    this.ws = undefined;
    this.callbacks?.onStatus("stopped");
  }
}
