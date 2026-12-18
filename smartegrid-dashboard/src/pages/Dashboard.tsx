import { useEffect, useMemo, useState } from "react";
import { fetchMeter, isRequestCancelled } from "../api/client";
import { useLiveReadings } from "../stream/useLiveReadings";
import { LiveUsageChart } from "../components/LiveUsageChart";
import { MeterLoadBars } from "../components/MeterLoadBars";
import { AnalyticsMetric } from "../components/AnalyticsMetric";
import { BusinessAnalysisPanel } from "../components/BusinessAnalysisPanel";
import { AIAnalysisControls } from "../components/AIAnalysisControls";
import { AIAnalysisPanel } from "../components/AIAnalysisPanel";
import { AnalyticsStatePanel } from "../components/AnalyticsStatePanel";

const band = { off_peak: "Off-peak", peak: "Peak", weekend: "Weekend" } as Record<string, string>;

type Live = ReturnType<typeof useLiveReadings>;

// Stage 5A live view. The stream itself now lives in App so alerts keep arriving on every page.
export function Dashboard(live: Live) {
  const { history, latest, paused, togglePause, setSpeed, historyHorizonHours } = live;
  const [meter, setMeter] = useState("M001");
  const activeMeter = latest.some(reading => reading.meter_id === meter) ? meter : latest[0]?.meter_id ?? meter;
  const series = history[activeMeter] ?? [];
  const now = series[series.length - 1];
  const [meterName, setMeterName] = useState<string | null>(null);

  useEffect(() => {
    if (live.mode === "backend" && activeMeter) live.refreshAnalysis();
  }, [activeMeter]);

  useEffect(() => {
    if (live.mode !== "backend" || !activeMeter) {
      setMeterName(null);
      return;
    }

    const controller = new AbortController();
    fetchMeter(activeMeter, controller.signal)
      .then(detail => setMeterName(detail.name))
      .catch(error => {
        if (!isRequestCancelled(error)) setMeterName(null);
      });
    return () => controller.abort();
  }, [live.mode, activeMeter]);

  const day = useMemo(() => {
    const today = series.filter(r => now && r.timestamp.slice(0, 10) === now.timestamp.slice(0, 10));
    const sum = (k: "energy_kwh" | "estimated_cost_eur" | "grid_emissions_kg_co2e" | "solar_generation_kwh") => today.reduce((a, r) => a + (r[k] ?? 0), 0);
    return {
      kwh: sum("energy_kwh"),
      eur: sum("estimated_cost_eur"),
      co2: sum("grid_emissions_kg_co2e"),
      solar: sum("solar_generation_kwh"),
      averageW: today.length ? today.reduce((total, reading) => total + reading.power_w, 0) / today.length : null,
      peakW: today.length ? Math.max(...today.map(reading => reading.power_w)) : null,
      spikes: today.filter(r => r.anomaly).length,
    };
  }, [series, now]);

  if (!now) return <p className="loading">{latest.length ? "Loading meter history…" : "Connecting to meters…"}</p>;

  const summary = live.summary;
  const isBackend = live.mode === "backend";
  const tariff = now.tariff_band ? band[now.tariff_band] ?? now.tariff_band : "Unavailable";
  const combinedLabel = live.latestSynchronized ? "Combined now" : "Combined observed";
  const observedPeriod = isBackend && summary
    ? `${summary.start.slice(0, 19)} to ${summary.end.slice(0, 19)} (common timestamp window${live.latestSynchronized ? "" : "; meter coverage incomplete"})`
    : undefined;
  const hasTariffData = series.some(reading => reading.tariff_band !== null);
  const hasAnomalyData = series.some(reading => reading.anomaly !== null || reading.anomaly_type !== null);
  const coverage = live.historyCoverage[activeMeter];
  const coverageLabel = coverage
      ? coverage.status === "complete"
      ? `physical coverage ${((coverage.ratio ?? 0) * 100).toFixed(1)}%`
      : coverage.status === "incomplete" ? "physical coverage incomplete" : "physical coverage unknown"
    : "physical coverage unavailable";
  const analysisResult = live.analysis.status === "available"
    ? live.analysis.data.results.find(result => result.meter_id === activeMeter)
    : undefined;
  const aiAnalysisResult = live.aiAnalysis.status === "available"
    ? live.aiAnalysis.data.results.find(result => result.meter_id === activeMeter)
    : undefined;
  return (
    <>
      <div className="toolbar end">
        <div className="controls">
          <select value={activeMeter} onChange={e => setMeter(e.target.value)} aria-label="Meter">
            {latest.map(r => <option key={r.meter_id} value={r.meter_id}>{r.meter_id} – {r.building_type}</option>)}
          </select>
          {live.canControlReplay && <>
            <button onClick={togglePause}>{paused ? "Resume" : "Pause"}</button>
            <button onClick={() => setSpeed(1000)}>1×</button>
            <button onClick={() => setSpeed(150)}>Fast</button>
          </>}
        </div>
        <span className="controls-note">{isBackend ? (live.latestSynchronized ? "Live backend stream · meters synchronized" : "Live backend stream · waiting for a synchronized meter tick") : "Replay cadence is independent of measurement timestamps"}</span>
      </div>

      <section className="meter">
        <div className="readout"><span className="big">{(now.power_w / 1000).toFixed(2)}</span><span className="unit">kW now</span></div>
        <dl>
          <div><dt>Time</dt><dd>{now.timestamp.slice(0, 16)}</dd></div>
          <div><dt>Tariff</dt><dd className={now.tariff_band ?? undefined}>{tariff}</dd></div>
          <div><dt>{combinedLabel}</dt><dd>{(live.combinedLatestPower / 1000).toFixed(2)} kW</dd></div>
          <div><dt>{isBackend ? "API window energy" : "Today"}</dt><dd>{isBackend ? <AnalyticsMetric value={summary?.total_energy_kwh} suffix=" kWh" /> : `${day.kwh.toFixed(2)} kWh`}</dd></div>
          <div><dt>{isBackend ? "API window average" : "Average sample"}</dt><dd>{isBackend ? <AnalyticsMetric value={summary?.average_power_w} suffix=" W" /> : <AnalyticsMetric value={day.averageW} suffix=" W" />}</dd></div>
          <div><dt>{isBackend ? "API window peak" : "Peak sample"}</dt><dd>{isBackend ? <AnalyticsMetric value={summary?.peak_power_w} suffix=" W" /> : <AnalyticsMetric value={day.peakW} suffix=" W" />}</dd></div>
          <div><dt>{isBackend ? "API window solar" : "Solar today"}</dt><dd>{isBackend ? <AnalyticsMetric value={summary?.total_solar_generation_kwh} suffix=" kWh" /> : `${day.solar.toFixed(2)} kWh`}</dd></div>
          <div><dt>{isBackend ? "API window cost" : "Cost today"}</dt><dd>{isBackend ? <AnalyticsMetric value={summary?.total_cost_eur} suffix=" EUR" /> : `€${day.eur.toFixed(2)}`}</dd></div>
          <div><dt>{isBackend ? "API window CO₂" : "CO₂ today"}</dt><dd>{isBackend ? <AnalyticsMetric value={summary?.total_emissions_kg_co2e} suffix=" kg" /> : `${day.co2.toFixed(2)} kg`}</dd></div>
          <div><dt>{isBackend ? "Flagged" : "Spikes today"}</dt><dd className={isBackend ? "metric-unavailable" : day.spikes ? "alert" : ""}>{isBackend ? <AnalyticsMetric value={summary?.anomaly_count} precision={0} /> : day.spikes}</dd></div>
        </dl>
      </section>

      <section className="panel">
        <h2>{meterName ? `${activeMeter} — ${meterName}` : activeMeter} — last {historyHorizonHours} hours</h2>
        <p className="legend">
          <i className="l-live" /> Power
          {hasTariffData && <><i className="l-peak" /> Peak tariff</>}
          {hasAnomalyData && <><i className="l-alert" /> Unusual spike</>}
          {observedPeriod && ` · API summary: ${observedPeriod}`}
          {isBackend && ` · ${coverageLabel}`}
        </p>
        <LiveUsageChart data={series} />
      </section>

      {isBackend && (
        <AIAnalysisControls
          defaultMode="live_causal"
          defaultHorizonHours={historyHorizonHours}
          state={live.aiAnalysis}
          onRun={live.requestAIAnalysis}
        />
      )}

      {isBackend && analysisResult && live.analysis.status === "available" && (
        <BusinessAnalysisPanel analysis={live.analysis.data} result={analysisResult} />
      )}
      {isBackend && !analysisResult && live.analysis.status !== "available" && live.analysis.status !== "empty" && (
        <AnalyticsStatePanel title="Business Logic" state={live.analysis} />
      )}

      {isBackend && aiAnalysisResult && live.aiAnalysis.status === "available" && (
        <AIAnalysisPanel analysis={live.aiAnalysis.data} result={aiAnalysisResult} />
      )}
      {isBackend && (!aiAnalysisResult || live.aiAnalysis.status !== "available") && (
        <AnalyticsStatePanel
          title="AI Engine"
          state={live.aiAnalysis.status === "available"
            ? { status: "empty", detail: "No AI result is available for the selected meter." }
            : live.aiAnalysis}
        />
      )}

      <section className="panel">
        <h2>All meters right now</h2>
        <MeterLoadBars latest={latest} selected={activeMeter} onSelect={setMeter} />
      </section>
    </>
  );
}
