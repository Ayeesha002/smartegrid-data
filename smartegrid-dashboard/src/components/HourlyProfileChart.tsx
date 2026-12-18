import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AIHourlyProfile } from "../types";

const profileColor: Record<AIHourlyProfile["classification"], string> = {
  PEAK: "var(--warning)",
  LOW: "var(--teal)",
  NORMAL: "var(--telemetry)",
};

export function HourlyProfileChart({ profiles }: { profiles: AIHourlyProfile[] }) {
  const rows = [...profiles].sort((left, right) => left.hour - right.hour);
  if (!rows.length) return <p className="empty">No retrospective hourly profile was returned for this scope.</p>;

  return (
    <div className="profile-chart" aria-label="Retrospective hourly energy profile">
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis
            dataKey="hour"
            tickFormatter={hour => `${hour}:00`}
            tick={{ fontSize: 11, fill: "var(--muted)" }}
            interval="preserveStartEnd"
          />
          <YAxis unit=" kWh" tick={{ fontSize: 11, fill: "var(--muted)" }} width={68} />
          <Tooltip
            labelFormatter={hour => `${hour}:00 profile`}
            formatter={(value: number, _name, item) => [
              `${value.toFixed(2)} kWh`,
              `${item?.payload?.classification ?? "Hourly"} average`,
            ]}
          />
          <Bar dataKey="average_kwh" name="Average hourly energy" isAnimationActive={false}>
            {rows.map(profile => (
              <Cell key={profile.profile_id} fill={profileColor[profile.classification]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <p className="chart-caption">Average observed hourly energy. This is an analytical profile, not instantaneous power.</p>
    </div>
  );
}
