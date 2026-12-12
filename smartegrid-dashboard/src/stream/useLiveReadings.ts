import { useEffect, useRef, useState } from "react";
import { CsvReplaySource, WebSocketSource, type ReadingSource } from "./sources";
import type { Reading } from "../types";

const WINDOW = 96; // keep last 24 h of 15-min points per meter

export function useLiveReadings() {
  const [history, setHistory] = useState<Record<string, Reading[]>>({});
  const [latest, setLatest] = useState<Reading[]>([]);
  const [paused, setPaused] = useState(false);
  const src = useRef<ReadingSource>();

  useEffect(() => {
    let cancelled = false;
    const onTick = (batch: Reading[]) => {
      setLatest(batch);
      setHistory(h => {
        const next = { ...h };
        batch.forEach(r => { next[r.meter_id] = [...(next[r.meter_id] ?? []), r].slice(-WINDOW); });
        return next;
      });
    };
    (async () => {
      const s = import.meta.env.VITE_DATA_SOURCE === "ws"
        ? new WebSocketSource(import.meta.env.VITE_WS_URL)
        : await new CsvReplaySource().init();
      if (cancelled) return;
      src.current = s; s.start(onTick);
    })();
    return () => { cancelled = true; src.current?.stop(); };
  }, []);

  const togglePause = () => { paused ? src.current?.setSpeed?.(1000) : src.current?.stop(); setPaused(!paused); };
  const setSpeed = (ms: number) => { src.current?.setSpeed?.(ms); setPaused(false); };
  return { history, latest, paused, togglePause, setSpeed };
}
