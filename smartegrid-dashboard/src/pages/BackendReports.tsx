import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveReadingsState } from "../stream/useLiveReadings";
import { ApiError, fetchReport, isRequestCancelled, type ReportFormat } from "../api/client";
import { addSecondsNaive, differenceNaiveMs } from "../utils/time";
import { MetricCard, MetricCardGrid } from "../components/MetricCard";

const ALL_METERS = "all";

export function BackendReports({ live }: { live: LiveReadingsState }) {
  const [meter, setMeter] = useState(ALL_METERS);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [format, setFormat] = useState<ReportFormat>("pdf");
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [error, setError] = useState("");
  const [downloadedName, setDownloadedName] = useState("");
  const controllerRef = useRef<AbortController>();

  const meters = useMemo(() => {
    const names = new Map(live.meters.map(item => [item.meter_id, item.building_type]));
    return [...new Set([
      ...live.meters.map(item => item.meter_id),
      ...live.latest.map(item => item.meter_id),
    ])].sort().map(meterId => ({ meterId, buildingType: names.get(meterId) }));
  }, [live.meters, live.latest]);

  useEffect(() => {
    const latestDate = live.latestTimestamp?.slice(0, 10);
    const summaryStart = live.summary?.start.slice(0, 10);
    const summaryEnd = live.summary?.end.slice(0, 10);
    const fallbackEnd = latestDate ? nextDate(latestDate) : "";
    setFrom(current => current || summaryStart || latestDate || "");
    setTo(current => current || summaryEnd || fallbackEnd);
  }, [live.latestTimestamp, live.summary?.start, live.summary?.end]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const meterIds = meters.map(item => item.meterId);
  const selectedMeterIds = meter === ALL_METERS ? meterIds : [meter];
  const intervalSeconds = declaredCommonInterval(live);
  const estimatedReadings = intervalSeconds && from && to && from < to
    ? Math.ceil(differenceNaiveMs(`${to}T00:00:00`, `${from}T00:00:00`) / 1000 / intervalSeconds) * selectedMeterIds.length
    : undefined;
  const selectionMessage = reportSelectionMessage(selectedMeterIds, from, to, estimatedReadings);
  const canDownload = !selectionMessage && state !== "loading";
  const formatDescription = format === "pdf"
    ? "Energy summary with observed aggregates and threshold-alert count."
    : "Telemetry export with bounded row-level source data.";

  const download = async () => {
    if (!canDownload) {
      setState("error");
      setError(selectionMessage || "Choose a valid report scope.");
      return;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState("loading");
    setError("");
    setDownloadedName("");
    try {
      const result = await fetchReport({
        meter_ids: selectedMeterIds,
        start: `${from}T00:00:00`,
        end: `${to}T00:00:00`,
        format,
      }, controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownloadedName(result.filename);
      setState("success");
    } catch (requestError) {
      if (isRequestCancelled(requestError)) return;
      setState("error");
      setError(reportErrorMessage(requestError));
    }
  };

  return (
    <section className="panel report-download">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Read-only download</p>
          <h2>Historical reports</h2>
          <p className="sub">Reports use the backend’s naive half-open range: start is inclusive and end is exclusive. No report is retained by the server.</p>
        </div>
        <span className="status-chip neutral">Max 10 meters · 10,000 readings</span>
      </div>

      <MetricCardGrid className="report-format-cards">
        <MetricCard scope="PDF" label="Energy summary" value="PDF report" detail="Observed energy, solar, grid, weighted average power, observed peak, and threshold-alert count." tone="energy" />
        <MetricCard scope="CSV" label="Telemetry export" value="CSV report" detail="Bounded selected telemetry rows. AI findings and recommendations are not included." tone="telemetry" />
      </MetricCardGrid>

      <div className="fields">
        <label>Meter
          <select value={meter} onChange={event => setMeter(event.target.value)} disabled={state === "loading"}>
            <option value={ALL_METERS}>All available meters ({meterIds.length})</option>
            {meters.map(item => <option key={item.meterId} value={item.meterId}>{item.meterId}{item.buildingType ? ` · ${item.buildingType}` : ""}</option>)}
          </select>
        </label>
        <label>Start · inclusive
          <input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} disabled={state === "loading"} />
        </label>
        <label>End · exclusive date
          <input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} disabled={state === "loading"} />
        </label>
        <label>Format
          <select value={format} onChange={event => setFormat(event.target.value as ReportFormat)} disabled={state === "loading"}>
            <option value="pdf">PDF · energy summary</option>
            <option value="csv">CSV · telemetry export</option>
          </select>
        </label>
      </div>
      <p className="sub">{formatDescription} The backend remains authoritative for exact matched reading counts and rejects oversized selections without truncation.</p>
      {estimatedReadings !== undefined && estimatedReadings > 10000 && (
        <p className="notice">The selected range could exceed the 10,000-reading backend limit based on declared source intervals. Narrow the period or select fewer meters.</p>
      )}
      {selectionMessage && <p className="notice">{selectionMessage}</p>}
      <div className="toolbar">
        <button type="button" onClick={download} disabled={!canDownload}>
          {state === "loading" ? "Preparing download…" : `Download ${format.toUpperCase()}`}
        </button>
        {state === "success" && <span className="sub" role="status">Downloaded <code>{downloadedName}</code>.</span>}
        {state === "error" && <span className="errors" role="alert">{error}</span>}
      </div>
    </section>
  );
}

function declaredCommonInterval(live: LiveReadingsState): number | undefined {
  const intervals = [...new Set(live.latest
    .map(reading => reading.interval_seconds)
    .filter((interval): interval is number => typeof interval === "number" && interval > 0))];
  return intervals.length === 1 ? intervals[0] : undefined;
}

function reportSelectionMessage(meterIds: string[], from: string, to: string, estimatedReadings?: number): string {
  if (meterIds.length < 1) return "Wait for meter metadata before selecting a report scope.";
  if (meterIds.length > 10) return "Reports support at most 10 meters.";
  if (!from || !to) return "Select both a start and end date.";
  if (from >= to) return "The exclusive end date must be after the inclusive start date.";
  if (estimatedReadings !== undefined && estimatedReadings > 10000) return "This selection exceeds the estimated 10,000-reading limit.";
  return "";
}

function nextDate(date: string): string {
  return addSecondsNaive(`${date}T00:00:00`, 24 * 60 * 60).slice(0, 10);
}

function reportErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body as { detail?: unknown } | undefined;
    const detail = body?.detail;
    if (typeof detail === "string") return `Report download failed (${error.status}): ${detail}`;
    if (detail && typeof detail === "object" && "message" in detail && typeof detail.message === "string") {
      return `Report download failed (${error.status}): ${detail.message}`;
    }
    return `Report download failed (${error.status}).`;
  }
  return error instanceof Error ? error.message : "Report download failed.";
}
