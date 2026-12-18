import type { Reading } from "../types";
import { naiveDayOfWeek } from "../utils/time";

export type BuildingType = "Home" | "Office";
export type Role = "administrator" | "facility_manager" | "residential";
export interface Tariffs { off_peak: number; peak: number; weekend: number; peakStart: string; peakEnd: string; }
export interface Schedule { start: string; end: string; weekdaysOnly: boolean; }
export interface Thresholds { maxW: number; offHoursW: number; }
export interface Settings {
  tariffs: Tariffs;
  schedules: Record<BuildingType, Schedule>;
  thresholds: Record<BuildingType, Thresholds>;
  useMeterFlags: boolean;
}

// Rates match public/data/tariff_schedule.csv. Limits sit above the highest normal reading in the 7-day sample.
export const DEFAULTS: Settings = {
  tariffs: { off_peak: 0.18, peak: 0.25, weekend: 0.2, peakStart: "07:00", peakEnd: "22:00" },
  schedules: {
    Home: { start: "06:00", end: "23:00", weekdaysOnly: false },
    Office: { start: "08:00", end: "18:00", weekdaysOnly: true },
  },
  thresholds: { Home: { maxW: 3500, offHoursW: 1800 }, Office: { maxW: 4500, offHoursW: 1400 } },
  useMeterFlags: true,
};

const isWeekend = (ts: string) => { const d = naiveDayOfWeek(ts); return d === 0 || d === 6; };
const inWindow = (ts: string, start: string, end: string) => { const t = ts.slice(11, 16); return t >= start && t < end; };
export const typeOf = (r: Reading): BuildingType => (r.building_type === "Office" ? "Office" : "Home");

export function isActiveHours(r: Reading, s: Settings) {
  const sch = s.schedules[typeOf(r)];
  if (sch.weekdaysOnly && isWeekend(r.timestamp)) return false;
  return inWindow(r.timestamp, sch.start, sch.end);
}

// Re-price a reading with the configured tariffs, so a saved change shows up everywhere.
export function price(r: Reading, t: Tariffs): Reading {
  const band = isWeekend(r.timestamp) ? "weekend" : inWindow(r.timestamp, t.peakStart, t.peakEnd) ? "peak" : "off_peak";
  return { ...r, tariff_band: band, estimated_cost_eur: r.energy_kwh * t[band] };
}

export function validate(s: Settings): string[] {
  const errors: string[] = [];
  const { tariffs: t } = s;
  ([["Off-peak", t.off_peak], ["Peak", t.peak], ["Weekend", t.weekend]] as const).forEach(([n, v]) => {
    if (!(v > 0 && v <= 5)) errors.push(`${n} rate must be above 0 and at most €5 per kWh.`);
  });
  if (!(t.peakStart < t.peakEnd)) errors.push("Peak start must be earlier than peak end.");
  (["Home", "Office"] as const).forEach(b => {
    if (!(s.schedules[b].start < s.schedules[b].end)) errors.push(`${b}: opening time must be earlier than closing time.`);
    const th = s.thresholds[b];
    if (!(th.maxW > 0 && th.offHoursW > 0)) errors.push(`${b}: power limits must be above 0 W.`);
    else if (th.offHoursW > th.maxW) errors.push(`${b}: the off-hours limit cannot exceed the overall limit.`);
  });
  return errors;
}
