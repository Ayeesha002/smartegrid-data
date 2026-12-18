import type { Reading } from "../types";
import { isActiveHours, price, typeOf, type Settings } from "./settings";

export interface Recommendation { id: string; meter_id: string; title: string; detail: string; savingEur: number; }
const SHIFT = 0.15; // assumed share of peak-time use that can be moved

// Placeholder rules so the screen works; the real ones come from Stage 3C (recommendations table).
export function recommend(history: Reading[], s: Settings): Recommendation[] {
  const byMeter = new Map<string, Reading[]>();
  history.forEach(r => { byMeter.get(r.meter_id)?.push(r) ?? byMeter.set(r.meter_id, [r]); });
  const out: Recommendation[] = [];
  byMeter.forEach((raw, id) => {
    const rows = raw.map(r => price(r, s.tariffs));
    const off = rows.filter(r => !isActiveHours(r, s));
    if (off.length) {
      const median = off.map(r => r.power_w).sort((a, b) => a - b)[Math.floor(off.length / 2)];
      const excess = off.reduce((sum, r) => sum + (Math.max(0, r.power_w - median) / 4000) * s.tariffs[r.tariff_band as "peak"], 0);
      out.push({ id: `${id}|off_hours`, meter_id: id, savingEur: excess, title: "Trim use outside operating hours",
        detail: `Typical off-hours load is ${(median / 1000).toFixed(2)} kW. This is the cost of everything above that level: check equipment left running.` });
    }
    const peakKwh = rows.filter(r => r.tariff_band === "peak").reduce((a, r) => a + r.energy_kwh, 0);
    const gap = s.tariffs.peak - s.tariffs.off_peak;
    if (peakKwh && gap > 0) out.push({ id: `${id}|shift`, meter_id: id, savingEur: peakKwh * SHIFT * gap, title: "Move flexible loads off peak",
      detail: `Assumes ${SHIFT * 100}% of peak-time use (${peakKwh.toFixed(0)} kWh) can move to off-peak hours${typeOf(raw[0]) === "Home" ? ", such as laundry or water heating" : ", such as charging or pre-cooling"}.` });
  });
  return out.filter(r => r.savingEur >= 0.05).sort((a, b) => b.savingEur - a.savingEur);
}
