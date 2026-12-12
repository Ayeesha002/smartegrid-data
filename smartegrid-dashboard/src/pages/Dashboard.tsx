import { useMemo, useState } from "react";
import { useLiveReadings } from "../stream/useLiveReadings";
import { LiveUsageChart } from "../components/LiveUsageChart";
import { MeterLoadBars } from "../components/MeterLoadBars";

const band = { off_peak: "Off-peak", peak: "Peak", weekend: "Weekend" } as Record<string, string>;

type Live = ReturnType<typeof useLiveReadings>;

// Stage 5A live view. The stream itself now lives in App so alerts keep arriving on every page.
export function Dashboard({ history, latest, paused, togglePause, setSpeed }: Live) {
  const [meter, setMeter] = useState("M001");
  const series = history[meter] ?? [];
  const now = series[series.length - 1];

  const day = useMemo(() => {
    const today = series.filter(r => now && r.timestamp.slice(0, 10) === now.timestamp.slice(0, 10));
    const sum = (k: "energy_kwh" | "estimated_cost_eur" | "grid_emissions_kg_co2e") => today.reduce((a, r) => a + r[k], 0);
    return { kwh: sum("energy_kwh"), eur: sum("estimated_cost_eur"), co2: sum("grid_emissions_kg_co2e"), spikes: today.filter(r => r.anomaly).length };
  }, [series, now]);

  if (!now) return <p className="loading">Connecting to meters…</p>;
  return (
    <>
      <div className="toolbar end">
        <div className="controls">
          <select value={meter} onChange={e => setMeter(e.target.value)} aria-label="Meter">
            {latest.map(r => <option key={r.meter_id} value={r.meter_id}>{r.meter_id} – {r.building_type}</option>)}
          </select>
          <button onClick={togglePause}>{paused ? "Resume" : "Pause"}</button>
          <button onClick={() => setSpeed(1000)}>1×</button>
          <button onClick={() => setSpeed(150)}>Fast</button>
        </div>
      </div>

      <section className="meter">
        <div className="readout"><span className="big">{(now.power_w / 1000).toFixed(2)}</span><span className="unit">kW now</span></div>
        <dl>
          <div><dt>Time</dt><dd>{now.timestamp.slice(0, 16)}</dd></div>
          <div><dt>Tariff</dt><dd className={now.tariff_band}>{band[now.tariff_band] ?? now.tariff_band}</dd></div>
          <div><dt>Today</dt><dd>{day.kwh.toFixed(2)} kWh</dd></div>
          <div><dt>Cost today</dt><dd>€{day.eur.toFixed(2)}</dd></div>
          <div><dt>CO₂ today</dt><dd>{day.co2.toFixed(2)} kg</dd></div>
          <div><dt>Spikes today</dt><dd className={day.spikes ? "alert" : ""}>{day.spikes}</dd></div>
        </dl>
      </section>

      <section className="panel">
        <h2>{meter} — last 24 hours</h2>
        <p className="legend"><i className="l-live" /> Power <i className="l-peak" /> Peak tariff <i className="l-alert" /> Unusual spike</p>
        <LiveUsageChart data={series} />
      </section>

      <section className="panel">
        <h2>All meters right now</h2>
        <MeterLoadBars latest={latest} selected={meter} onSelect={setMeter} />
      </section>
    </>
  );
}
