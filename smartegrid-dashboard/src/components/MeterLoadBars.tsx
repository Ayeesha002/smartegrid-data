import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import type { Reading } from "../types";

// Current load of every meter at this tick; click a bar to focus that meter.
export function MeterLoadBars({ latest, selected, onSelect }: { latest: Reading[]; selected: string; onSelect: (id: string) => void }) {
  const rows = latest.map(r => ({ id: r.meter_id, kw: r.power_w / 1000 }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
        <XAxis dataKey="id" tick={{ fontSize: 11, fill: "var(--muted)" }} />
        <YAxis unit=" kW" tick={{ fontSize: 11, fill: "var(--muted)" }} width={64} />
        <Tooltip formatter={(v: number) => `${v.toFixed(2)} kW`} />
        <Bar dataKey="kw" isAnimationActive={false} onClick={(d: { id: string }) => onSelect(d.id)} cursor="pointer">
          {rows.map(r => <Cell key={r.id} fill={r.id === selected ? "var(--live)" : "var(--bar)"} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
