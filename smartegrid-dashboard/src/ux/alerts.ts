import type { Reading } from "../types";
import { isActiveHours, typeOf, type Settings } from "./settings";
import { compareTimestamps, differenceNaiveMs } from "../utils/time";

export type AlertState = "unread" | "acknowledged" | "resolved";
export interface Alert {
  id: string; meter_id: string; building_type: string;
  started: string; lastSeen: string; peakW: number;
  reasons: string[]; severity: "high" | "medium"; state: AlertState;
}

const FLAGS: Record<string, string> = { spike: "Unusual spike", sustained_high: "Sustained high use", unexpected_drop: "Unexpected drop" };
// A breach within an hour of the previous one is the same episode.
const GAP_MS = 60 * 60 * 1000;

function reasonsFor(r: Reading, s: Settings) {
  const th = s.thresholds[typeOf(r)];
  const out: string[] = [];
  if (r.power_w > th.maxW) out.push("Above power limit");
  else if (!isActiveHours(r, s) && r.power_w > th.offHoursW) out.push("High use outside operating hours");
  if (s.useMeterFlags && r.anomaly) out.push(r.anomaly_type ? (FLAGS[r.anomaly_type] ?? "Unusual reading") : "Unusual reading");
  return out;
}

// One alert per episode on a meter, not one per source observation.
// Safe to call twice with the same batch.
export function addBatch(alerts: Alert[], batch: Reading[], s: Settings): Alert[] {
  let next = alerts;
  for (const r of batch) {
    const reasons = reasonsFor(r, s);
    if (!reasons.length) continue;
    // already covered (also handles the replay looping back to the start of the week)
    if (next.some(a => a.meter_id === r.meter_id
      && compareTimestamps(r.timestamp, a.started) >= 0
      && compareTimestamps(r.timestamp, a.lastSeen) <= 0)) continue;
    const i = next.findIndex(a => a.meter_id === r.meter_id
      && a.state !== "resolved"
      && compareTimestamps(r.timestamp, a.lastSeen) > 0
      && differenceNaiveMs(r.timestamp, a.lastSeen) <= GAP_MS);
    const high = reasons.includes("Above power limit");
    if (i >= 0) {
      const a = next[i];
      next = next.map((x, j) => j !== i ? x : {
        ...a, lastSeen: r.timestamp, peakW: Math.max(a.peakW, r.power_w),
        reasons: [...new Set([...a.reasons, ...reasons])], severity: high ? "high" : a.severity,
      });
    } else {
      next = [{
        id: `${r.meter_id}|${r.timestamp}`, meter_id: r.meter_id, building_type: r.building_type,
        started: r.timestamp, lastSeen: r.timestamp, peakW: r.power_w,
        reasons, severity: high ? ("high" as const) : ("medium" as const), state: "unread" as const,
      }, ...next].slice(0, 200);
    }
  }
  return next;
}
