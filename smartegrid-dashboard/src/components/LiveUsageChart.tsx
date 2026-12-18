import { ComposedChart, Line, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceArea } from "recharts";
import type { Reading } from "../types";
import { compareTimestamps, differenceNaiveMs } from "../utils/time";
import { inferMeasurementIntervalSeconds } from "../utils/interval";

const hhmm = (t: string) => t.slice(11, 16);

interface ChartRow {
  t: string;
  kw: number | null;
  gapKw: number | null;
  spike: number | null;
  tariff_band: string | null;
  gap: boolean;
}

const tooltipContentStyle = {
  backgroundColor: "var(--surface-strong)",
  border: "1px solid var(--grid)",
  borderRadius: "8px",
  boxShadow: "0 10px 24px rgb(0 0 0 / 28%)",
  color: "var(--ink)",
};

const tooltipLabelStyle = {
  color: "var(--ink)",
  fontWeight: 600,
  marginBottom: "4px",
};

const tooltipItemStyle = {
  color: "var(--ink)",
  padding: "2px 0",
};

// Timestamp-based power curve for one meter. A known source interval lets the
// chart break the line across missing observations; no synthetic zero is added.
export function LiveUsageChart({ data }: { data: Reading[] }) {
  const ordered = [...data].sort((left, right) => compareTimestamps(left.timestamp, right.timestamp));
  const intervalSeconds = inferMeasurementIntervalSeconds(ordered);
  const showDate = ordered.length > 1 && ordered[0].timestamp.slice(0, 10) !== ordered[ordered.length - 1].timestamp.slice(0, 10);
  const rows: ChartRow[] = ordered.map((reading, index) => {
    const gap = intervalSeconds !== undefined
      && index > 0
      && differenceNaiveMs(reading.timestamp, ordered[index - 1].timestamp) > intervalSeconds * 1000;
    const kw = reading.power_w / 1000;
    return {
      t: showDate ? `${reading.timestamp.slice(5, 10)} ${hhmm(reading.timestamp)}` : hhmm(reading.timestamp),
      kw: gap ? null : kw,
      gapKw: gap ? kw : null,
      spike: reading.anomaly ? kw : null,
      tariff_band: reading.tariff_band,
      gap,
    };
  });
  const peaks: { x1: string; x2: string }[] = [];
  rows.forEach((r, i) => {
    if (r.tariff_band !== "peak") return;
    if (i && rows[i - 1].tariff_band === "peak" && !r.gap) peaks[peaks.length - 1].x2 = r.t;
    else peaks.push({ x1: r.t, x2: r.t });
  });
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        {peaks.map((p, i) => <ReferenceArea key={i} x1={p.x1} x2={p.x2} fill="var(--peak)" fillOpacity={0.14} />)}
        <XAxis dataKey="t" tick={{ fontSize: 11, fill: "var(--muted)" }} interval="preserveStartEnd" minTickGap={32} />
        <YAxis unit=" kW" tick={{ fontSize: 11, fill: "var(--muted)" }} width={64} />
        <Tooltip
          contentStyle={tooltipContentStyle}
          labelStyle={tooltipLabelStyle}
          itemStyle={tooltipItemStyle}
          cursor={{ stroke: "var(--grid)", strokeWidth: 1 }}
          formatter={(v: number) => `${v.toFixed(2)} kW`}
          labelFormatter={l => `Time ${l}`}
        />
        <Line dataKey="kw" name="Power" stroke="var(--live)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
        <Scatter dataKey="gapKw" name="Observed after gap" fill="var(--live)" />
        <Scatter dataKey="spike" name="Unusual spike" fill="var(--alert)" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
