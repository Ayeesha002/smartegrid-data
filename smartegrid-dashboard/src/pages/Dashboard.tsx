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
import { MetricCard, MetricCardGrid } from "../components/MetricCard";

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
    const sumNullable = (k: "estimated_cost_eur" | "grid_emissions_kg_co2e" | "grid_import_kwh" | "grid_export_kwh") => (
      today.some(reading => reading[k] !== null && reading[k] !== undefined)
        ? today.reduce((total, reading) => total + ((reading[k] as number | null | undefined) ?? 0), 0)
        : null
    );
    return {
      kwh: sum("energy_kwh"),
      eur: sumNullable("estimated_cost_eur"),
      co2: sumNullable("grid_emissions_kg_co2e"),
      solar: sum("solar_generation_kwh"),
      gridImport: sumNullable("grid_import_kwh"),
      gridExport: sumNullable("grid_export_kwh"),
      spikes: today.filter(r => r.anomaly).length,
    };
  }, [series, now]);

  if (!now) return <p className="loading">{latest.length ? "Loading meter history…" : "Connecting to meters…"}</p>;

  const summary = live.summary;
  const isBackend = live.mode === "backend";
  const combinedLabel = live.latestSynchronized ? "Latest combined observed" : "Latest combined observed*";
  const latestDate = live.latestTimestamp?.slice(0, 10);
  const csvGlobalRows = Object.values(history).flat().filter(reading => reading.timestamp.slice(0, 10) === latestDate);
  const csvGlobalEnergy = csvGlobalRows.reduce((total, reading) => total + reading.energy_kwh, 0);
  const csvGlobalSolar = csvGlobalRows.reduce((total, reading) => total + reading.solar_generation_kwh, 0);
  const csvGlobalAverageW = csvGlobalRows.length ? csvGlobalRows.reduce((total, reading) => total + reading.power_w, 0) / csvGlobalRows.length : null;
  const csvGlobalPeakW = csvGlobalRows.length ? Math.max(...csvGlobalRows.map(reading => reading.power_w)) : null;
  const csvGlobalCost = csvGlobalRows.some(reading => reading.estimated_cost_eur !== null)
    ? csvGlobalRows.reduce((total, reading) => total + (reading.estimated_cost_eur ?? 0), 0)
    : null;
  const csvGlobalCarbon = csvGlobalRows.some(reading => reading.grid_emissions_kg_co2e !== null)
    ? csvGlobalRows.reduce((total, reading) => total + (reading.grid_emissions_kg_co2e ?? 0), 0)
    : null;
  const observedPeriod = isBackend && summary
    ? `${summary.start.slice(0, 19)} to ${summary.end.slice(0, 19)}`
    : latestDate ? `${latestDate} · CSV replay day` : "Waiting for a period";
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
  const selectedAnalysisUsable = analysisResult && (analysisResult.analysis_status === "complete" || analysisResult.analysis_status === "incomplete")
    ? analysisResult
    : undefined;
  const aiAnalysisResult = live.aiAnalysis.status === "available"
    ? live.aiAnalysis.data.results.find(result => result.meter_id === activeMeter)
    : undefined;
  const selectedAnalysis = selectedAnalysisUsable;
  const selectedCoverage = selectedAnalysis
    ? `${(selectedAnalysis.source_coverage_ratio * 100).toFixed(1)}% source coverage`
    : "Analysis not completed for this meter";
  const selectedEnergy = isBackend ? selectedAnalysis?.energy.total_energy_kwh : day.kwh;
  const selectedSolar = isBackend ? selectedAnalysis?.energy.solar_generation_kwh : day.solar;
  const selectedGridImport = isBackend ? selectedAnalysis?.energy.grid_import_kwh : day.gridImport;
  const selectedGridExport = isBackend ? selectedAnalysis?.energy.grid_export_kwh : day.gridExport;
  const selectedCost = isBackend ? selectedAnalysis?.cost?.net_cost_eur : day.eur;
  const selectedCarbon = isBackend ? selectedAnalysis?.carbon?.carbon_emissions_kg_co2e : day.co2;
  const selectedCostDetail = !isBackend
    ? day.eur === null ? "Unavailable: the CSV source has no cost field." : "CSV demo calculation."
    : !selectedAnalysis
      ? "Not evaluated: the selected meter has no completed Business Logic result."
      : selectedAnalysis.cost ? "Backend-provided value." : "Unavailable: tariff context is absent.";
  const selectedCarbonDetail = !isBackend
    ? day.co2 === null ? "Unavailable: the CSV source has no emissions field." : "CSV demo calculation."
    : !selectedAnalysis
      ? "Not evaluated: the selected meter has no completed Business Logic result."
      : selectedAnalysis.carbon ? "Backend-provided value." : "Unavailable: carbon context is absent.";
  const chartAverageW = series.length ? series.reduce((total, reading) => total + reading.power_w, 0) / series.length : null;
  const chartPeakW = series.length ? Math.max(...series.map(reading => reading.power_w)) : null;
  const thresholdAlertCount = selectedAnalysis
    ? selectedAnalysis.alerts.length
    : isBackend ? "Not evaluated" : day.spikes;
  return (
    <>
      <section className="overview-intro">
        <div>
          <p className="eyebrow">Overview</p>
          <h2>Energy at a glance</h2>
          <p className="sub">Global site metrics and the selected meter remain scoped separately. Historical values are labelled with their source period.</p>
        </div>
        <span className="period-chip">Period · {observedPeriod}</span>
      </section>
      <MetricCardGrid className="overview-metrics">
        <MetricCard
          scope="Site"
          label={combinedLabel}
          value={`${(live.combinedLatestPower / 1000).toFixed(2)} kW`}
          detail={live.latestSynchronized ? "All monitored meters share this source timestamp." : "Meter timestamps are not fully synchronized."}
          tone="telemetry"
        />
        <MetricCard
          scope="Site · selected period"
          label="Energy consumption"
          value={<AnalyticsMetric value={isBackend ? summary?.total_energy_kwh : csvGlobalEnergy} suffix=" kWh" />}
          detail={isBackend ? "Authoritative /summary result." : "CSV replay period."}
          tone="energy"
        />
        <MetricCard
          scope="Site · selected period"
          label="Solar generation"
          value={<AnalyticsMetric value={isBackend ? summary?.total_solar_generation_kwh : csvGlobalSolar} suffix=" kWh" />}
          detail="Energy quantity, not power."
          tone="energy"
        />
        <MetricCard
          scope="Site"
          label="Monitored meters"
          value={live.meters.length || latest.length}
          detail="Available meter identities in the current source."
          tone="neutral"
        />
        <MetricCard
          scope="Site · selected period"
          label="Average observed power"
          value={<AnalyticsMetric value={isBackend ? summary?.average_power_w : csvGlobalAverageW} suffix=" W" />}
          detail="Average of observed meter samples; not a physical load average."
          tone="telemetry"
        />
        <MetricCard
          scope="Site · selected period"
          label="Peak observed meter power"
          value={<AnalyticsMetric value={isBackend ? summary?.peak_power_w : csvGlobalPeakW} suffix=" W" />}
          detail="Highest observed meter sample, not an instantaneous physical peak."
          tone="warning"
        />
        <MetricCard
          scope="Site · selected period"
          label="Cost"
          value={<AnalyticsMetric value={isBackend ? summary?.total_cost_eur : csvGlobalCost} suffix=" EUR" />}
          detail={isBackend ? "Unavailable unless tariff context is supplied." : "CSV demo calculation."}
          tone="neutral"
        />
        <MetricCard
          scope="Site · selected period"
          label="Emissions"
          value={<AnalyticsMetric value={isBackend ? summary?.total_emissions_kg_co2e : csvGlobalCarbon} suffix=" kg CO₂e" />}
          detail={isBackend ? "Unavailable unless carbon context is supplied." : "CSV demo calculation."}
          tone="neutral"
        />
      </MetricCardGrid>
      {!live.latestSynchronized && isBackend && <p className="notice coverage-notice">* Combined observed power is a sum of the latest available meter readings, not a simultaneous site peak.</p>}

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

      <section className="meter selected-meter-summary">
        <div className="readout"><span className="big">{(now.power_w / 1000).toFixed(2)}</span><span className="unit">kW latest for {activeMeter}</span></div>
        <div className="meter-context">
          <span className="status-chip telemetry">{activeMeter} · {meterName ?? now.building_type}</span>
          <span className="sub">Source timestamp {now.timestamp.slice(0, 19)}</span>
          <span className="sub">{isBackend ? selectedCoverage : "CSV source observation"}</span>
        </div>
        <MetricCardGrid className="selected-metrics">
          <MetricCard scope="Selected meter" label="Energy consumption" value={<AnalyticsMetric value={selectedEnergy} suffix=" kWh" />} detail={isBackend ? "Selected meter analysis window." : "CSV replay day."} tone="energy" />
          <MetricCard scope="Selected meter" label="Solar generation" value={<AnalyticsMetric value={selectedSolar} suffix=" kWh" />} detail="Energy quantity." tone="energy" />
          <MetricCard scope="Selected meter" label="Grid import" value={<AnalyticsMetric value={selectedGridImport} suffix=" kWh" />} detail="Backend value when analysis is complete." tone="telemetry" />
          <MetricCard scope="Selected meter" label="Grid export" value={<AnalyticsMetric value={selectedGridExport} suffix=" kWh" />} detail="Backend value when analysis is complete." tone="telemetry" />
          <MetricCard scope="Selected meter" label="Average observed power" value={<AnalyticsMetric value={chartAverageW} suffix=" W" />} detail="Average of samples retained in this chart window." tone="neutral" />
          <MetricCard scope="Selected meter" label="Peak observed power" value={<AnalyticsMetric value={chartPeakW} suffix=" W" />} detail="Highest observed meter sample; not a physical instantaneous peak." tone="warning" />
          <MetricCard scope="Selected meter" label="Cost" value={<AnalyticsMetric value={selectedCost} suffix=" EUR" />} detail={selectedCostDetail} tone="neutral" />
          <MetricCard scope="Selected meter" label="Emissions" value={<AnalyticsMetric value={selectedCarbon} suffix=" kg CO₂e" />} detail={selectedCarbonDetail} tone="neutral" />
          <MetricCard scope="Selected meter" label="Measurement interval" value={now.interval_seconds ? `${now.interval_seconds}s` : "Unavailable"} detail="Persisted source duration; not inferred from spacing." tone="neutral" />
          <MetricCard scope="Selected meter" label="Threshold alerts" value={thresholdAlertCount} detail={isBackend ? "Business Logic only; Not evaluated is not zero." : "CSV demo flags."} tone={selectedAnalysis?.alerts.length ? "warning" : "neutral"} />
        </MetricCardGrid>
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
      {isBackend && !analysisResult && live.analysis.status === "available" && (
        <AnalyticsStatePanel title="Business Logic" state={{ status: "empty", detail: "No Business Logic result is available for the selected meter." }} />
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
