import type { Reading } from "../types";
import { comparableTimestamp } from "../utils/time";

export interface DayRow { date: string; kwh: number; eur: number; co2: number; peakKw: number; anomalies: number; }

// peakKw is the highest combined load of the selected meters sharing an
// observed timestamp. Missing observations are not treated as zero.
export function dailyRows(readings: Reading[]): DayRow[] {
  const days = new Map<string, DayRow>();
  const slot = new Map<string, number>();
  for (const r of readings) {
    const date = r.timestamp.slice(0, 10);
    const d = days.get(date) ?? { date, kwh: 0, eur: 0, co2: 0, peakKw: 0, anomalies: 0 };
    d.kwh += r.energy_kwh; d.eur += r.estimated_cost_eur ?? 0; d.co2 += r.grid_emissions_kg_co2e ?? 0; d.anomalies += r.anomaly ? 1 : 0;
    const timestamp = comparableTimestamp(r.timestamp);
    const w = (slot.get(timestamp) ?? 0) + r.power_w / 1000;
    slot.set(timestamp, w); d.peakKw = Math.max(d.peakKw, w);
    days.set(date, d);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export const totals = (rows: DayRow[]) => rows.reduce((t, r) => ({
  date: "Total", kwh: t.kwh + r.kwh, eur: t.eur + r.eur, co2: t.co2 + r.co2,
  peakKw: Math.max(t.peakKw, r.peakKw), anomalies: t.anomalies + r.anomalies,
}), { date: "Total", kwh: 0, eur: 0, co2: 0, peakKw: 0, anomalies: 0 });

export const HEAD = ["Date", "Energy (kWh)", "Cost (EUR)", "CO2 (kg)", "Peak load (kW)", "Flagged readings"];
export const cells = (r: DayRow) => [r.date, r.kwh.toFixed(2), r.eur.toFixed(2), r.co2.toFixed(2), r.peakKw.toFixed(2), String(r.anomalies)];

export function downloadCsv(rows: DayRow[], name: string) {
  const text = [HEAD, ...rows.map(cells), cells(totals(rows))].map(l => l.join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${name}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadPdf(rows: DayRow[], name: string, subtitle: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF();
  doc.setFontSize(16); doc.text("SmartEGrid energy report", 14, 18);
  doc.setFontSize(10); doc.text(subtitle, 14, 25);
  autoTable(doc, { startY: 30, head: [HEAD], body: rows.map(cells), foot: [cells(totals(rows))], showFoot: "lastPage" });
  doc.save(`${name}.pdf`);
}
