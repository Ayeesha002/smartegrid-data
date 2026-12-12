import { ComposedChart, Line, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceArea } from "recharts";
import type { Reading } from "../types";

const hhmm = (t: string) => t.slice(11, 16);

// Rolling 24 h power curve for one meter; peak-tariff periods shaded, anomalies in red.
export function LiveUsageChart({ data }: { data: Reading[] }) {
  const rows = data.map(r => ({ ...r, t: hhmm(r.timestamp), kw: r.power_w / 1000, spike: r.anomaly ? r.power_w / 1000 : null }));
  const peaks: { x1: string; x2: string }[] = [];
  rows.forEach((r, i) => {
    if (r.tariff_band !== "peak") return;
    if (i && rows[i - 1].tariff_band === "peak") peaks[peaks.length - 1].x2 = r.t; else peaks.push({ x1: r.t, x2: r.t });
  });
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        {peaks.map((p, i) => <ReferenceArea key={i} x1={p.x1} x2={p.x2} fill="var(--peak)" fillOpacity={0.14} />)}
        <XAxis dataKey="t" tick={{ fontSize: 11, fill: "var(--muted)" }} interval={11} />
        <YAxis unit=" kW" tick={{ fontSize: 11, fill: "var(--muted)" }} width={64} />
        <Tooltip formatter={(v: number) => `${v.toFixed(2)} kW`} labelFormatter={l => `Time ${l}`} />
        <Line dataKey="kw" name="Power" stroke="var(--live)" strokeWidth={2} dot={false} isAnimationActive={false} />
        <Scatter dataKey="spike" name="Unusual spike" fill="var(--alert)" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
