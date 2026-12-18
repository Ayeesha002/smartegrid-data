import { useEffect, useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import type { Reading } from "../types";
import { loadHistory } from "../ux/history";
import { price, type Settings } from "../ux/settings";
import { HEAD, cells, dailyRows, downloadCsv, downloadPdf, totals } from "../ux/reports";
import type { LiveReadingsState } from "../stream/useLiveReadings";
import { BackendReports } from "./BackendReports";

export function Reports({ settings, live }: { settings: Settings; live?: LiveReadingsState }) {
  if (live?.mode === "backend") return <BackendReports live={live} />;
  return <CsvReports settings={settings} />;
}

function CsvReports({ settings }: { settings: Settings }) {
  const [history, setHistory] = useState<Reading[]>();
  const [meter, setMeter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { loadHistory().then(setHistory).catch(() => setError("Could not load the meter history.")); }, []);

  const dates = useMemo(() => [...new Set((history ?? []).map(r => r.timestamp.slice(0, 10)))].sort(), [history]);
  const first = from || dates[0] || "", last = to || dates[dates.length - 1] || "";
  const rows = useMemo(() => dailyRows((history ?? [])
    .filter(r => { const d = r.timestamp.slice(0, 10); return (meter === "all" || r.meter_id === meter) && d >= first && d <= last; })
    .map(r => price(r, settings.tariffs))), [history, meter, first, last, settings]);

  if (!history) return <p className="loading">{error || "Loading history…"}</p>;
  const meters = [...new Set(history.map(r => r.meter_id))].sort();
  const name = `smartegrid_${meter}_${first}_${last}`;
  const subtitle = `${meter === "all" ? "All meters" : meter}, ${first} to ${last}. Simulated data.`;
  const exportPdf = () => { setError(""); downloadPdf(rows, name, subtitle).catch(() => setError("The PDF could not be created.")); };
  return (
    <section className="panel">
      <h2>Historical report</h2>
      <div className="toolbar">
        <label>Meter <select value={meter} onChange={e => setMeter(e.target.value)}><option value="all">All meters</option>{meters.map(m => <option key={m}>{m}</option>)}</select></label>
        <label>From <input type="date" value={first} min={dates[0]} max={last} onChange={e => setFrom(e.target.value)} /></label>
        <label>To <input type="date" value={last} min={first} max={dates[dates.length - 1]} onChange={e => setTo(e.target.value)} /></label>
        <button disabled={!rows.length} onClick={() => downloadCsv(rows, name)}>Export CSV</button>
        <button disabled={!rows.length} onClick={exportPdf}>Export PDF</button>
      </div>
      {error && <p className="errors" role="alert">{error}</p>}
      {!rows.length ? <p className="empty">No readings for this selection.</p> : <>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--muted)" }} />
            <YAxis unit=" kWh" tick={{ fontSize: 11, fill: "var(--muted)" }} width={72} />
            <Tooltip formatter={(v: number) => `${v.toFixed(1)} kWh`} />
            <Bar dataKey="kwh" name="Energy" fill="var(--live)" isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
        <div className="scroll">
          <table>
            <thead><tr>{HEAD.map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map(r => <tr key={r.date}>{cells(r).map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
            <tfoot><tr>{cells(totals(rows)).map((c, i) => <td key={i}>{c}</td>)}</tr></tfoot>
          </table>
        </div>
      </>}
    </section>
  );
}
