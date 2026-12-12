import { loadCsv } from "../data/loadCsv";
import type { Reading } from "../types";

// A source pushes one "tick" = all meters' readings for one 15-minute timestamp.
export interface ReadingSource { start(onTick: (batch: Reading[]) => void): void; stop(): void; setSpeed?(ms: number): void; }

// Virtual smart meters: replays the 7-day CSV as if it were live.
export class CsvReplaySource implements ReadingSource {
  private timer?: number; private i = 0; private ms = 1000;
  private batches: Reading[][] = []; private onTick?: (b: Reading[]) => void;
  async init() {
    const rows = await loadCsv<Reading>("energy_readings_7d.csv");
    const byTs = new Map<string, Reading[]>();
    rows.forEach(r => { const k = String(r.timestamp); (byTs.get(k) ?? byTs.set(k, []).get(k)!).push(r); });
    this.batches = [...byTs.keys()].sort().map(k => byTs.get(k)!);
    return this;
  }
  start(onTick: (b: Reading[]) => void) { this.onTick = onTick; this.loop(); }
  private loop() {
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      this.onTick?.(this.batches[this.i]);
      this.i = (this.i + 1) % this.batches.length; // loop the week forever
    }, this.ms);
  }
  setSpeed(ms: number) { this.ms = ms; if (this.onTick) this.loop(); }
  stop() { clearInterval(this.timer); }
}

// Real backend: FastAPI WebSocket sending JSON arrays of Reading.
export class WebSocketSource implements ReadingSource {
  private ws?: WebSocket; constructor(private url: string) {}
  start(onTick: (b: Reading[]) => void) {
    this.ws = new WebSocket(this.url);
    this.ws.onmessage = e => onTick(JSON.parse(e.data));
  }
  stop() { this.ws?.close(); }
}
