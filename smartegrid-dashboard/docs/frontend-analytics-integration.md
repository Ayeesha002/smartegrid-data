# SmartEGrid frontend analytics integration requirements

This document records the frontend boundary for the published backend
contracts. It does not define backend endpoints and does not authorize the
dashboard to calculate Business Logic or AI results in the browser.

## Current implementation boundary

Backend mode currently consumes only the documented telemetry and summary
interfaces:

- `GET /health`
- `GET /api/v1/meters`
- `GET /api/v1/meters/{meter_id}`
- `GET /api/v1/meters/latest`
- paginated `GET /api/v1/readings`
- `GET /api/v1/summary`
- `POST /api/v1/analysis` with `analysis_mode: "business_logic"`
- `POST /api/v1/analysis` with optional `ai_analysis_mode: "retrospective_batch"`
  or `"live_causal"`; AI requests use a 3600-second analysis interval
- `POST /api/v1/reports` for bounded synchronous PDF energy summaries or CSV
  telemetry exports; the server provides the attachment filename
- `WS /ws/live` with the existing `telemetry.updated` version `1.0` envelope

The dashboard does not call separate alert, recommendation, or AI endpoints.
AI results and read-only AI alerts/recommendations are nested in the documented
analysis response. Reports are synchronous, read-only downloads; durable report
jobs and notification delivery remain unavailable. CSV/demo mode retains its
existing browser-local demonstrations.

## Data flow and ownership

```text
REST/WebSocket telemetry
        |
        v
runtime validation -> latest-by-meter state
                    -> timestamp-bounded history-by-meter state
                    -> charts and nullable telemetry metrics

REST summary -------------------------------> authoritative aggregate metrics
POST /analysis -----------------------------> typed Business Logic presentation
                                                -> read-only threshold alerts
POST /analysis + AI mode ------------------> hourly AI findings and alerts
                                                -> retrospective recommendations
POST /reports ------------------------------> server-generated PDF/CSV download
```

The frontend owns transport validation, deduplication, ordering, bounded chart
retention, and presentation state. The backend remains authoritative for
persisted history, summaries, costs, emissions, alerts, recommendations, AI
results, and reports. The frontend only selects a bounded period and presents
returned values.

Latest readings are retained independently from chart history. A bounded chart
history must never be used to replace a server-side full-period summary.

## Live simulation status

Backend mode shows a compact live-simulation panel. Its reception state is
based on validated `telemetry.updated` WebSocket events received during the
current connection; a connected socket with no event is shown as waiting, not
as active telemetry. The panel reports the latest source measurement
timestamp, browser receipt time, and distinct meter IDs observed in the live
stream. It does not infer simulator speed or replay progress because those
values are not part of the backend contract. Source timestamps remain naive,
and the panel does not alter measurement intervals or analytical scheduling.

## Raw and processed telemetry

The existing required `Reading` fields remain unchanged. The frontend type and
validator also accept these optional known source fields when a future
documented payload provides them:

- `building_id`
- `voltage_v`, `current_a`, `power_factor`
- `occupancy`, `temperature_c`
- `tariff_rate_eur_per_kwh`
- battery charge, discharge, and state-of-charge quantities
- grid import and export quantities
- `interval_seconds` — additive backend observation-duration metadata

The backend REST and WebSocket contracts require positive integer
`interval_seconds`. CSV rows and legacy fixtures may omit it; those values keep
unknown physical coverage rather than receiving an inferred duration. Missing
analytical fields remain `undefined`/`null`; the frontend does not replace
unavailable values with zero.

## Interval semantics

These are separate concepts:

1. **Measurement interval** — the source observation coverage, such as 900 or
   3600 seconds, exposed as `interval_seconds`. It is independent of the
   simulator publishing cadence and analytical aggregation interval.
2. **Publishing cadence** — how often a simulator or WebSocket sends messages.
   It does not change the timestamp or physical coverage of a reading. CSV
   replay speed is only a publishing control.
3. **Analytical aggregation interval** — the window selected by a backend
   analytical service. It must be returned as result metadata rather than
   inferred from the number of frontend rows.

The default chart horizon is 24 hours and can be changed with
`VITE_HISTORY_HORIZON_HOURS`. Retention is timestamp-based, independently for
each meter. Missing observations are not filled with synthetic readings or
zeroes.

AI analysis is explicitly on demand. The dashboard offers 24-, 72-, and
168-hour historical periods; `VITE_AI_ANALYSIS_HORIZON_HOURS` sets the default
period (168 hours by default). The frontend caps this selector at 168 hours so
the maximum supported 900-second source frequency across 10 meters remains
within the backend's 10,000-reading request limit. AI requests use a separate
cancellable coordinator and are never triggered for each WebSocket event.

The frontend never infers backend measurement duration from timestamp spacing.
Missing or mixed interval metadata produces unknown physical coverage. Gaps,
overlaps, and observations crossing a requested boundary are not silently
filled or prorated.

## Temporal query boundaries

The backend uses half-open ranges:

```text
start <= timestamp < end
```

The dashboard preserves this interpretation. When the latest observation's
timestamp describes its start and `interval_seconds` is known, the physical
window is:

```text
physical_end = latest_timestamp + interval_seconds
physical_start = physical_end - configured_horizon
query = [physical_start, physical_end)
```

When interval metadata is absent, the frontend uses a timestamp-only fallback
that includes the latest timestamp at the source precision and marks physical
coverage unknown. It never adds an assumed 15-minute or 60-minute duration.
Multi-meter summaries and analysis requests use one common explicitly labeled
range. Per-meter synchronization and coverage remain visible in the analysis
response; readings from different per-meter periods are not combined silently.

Fractional timestamps up to microsecond precision are preserved when building
query boundaries. Historical timestamps remain naive and are not converted to
UTC or browser-local time.

Historical pagination is bounded and filtered per meter. A full page at the
safety limit is treated as incomplete and produces an error; it is never
silently treated as the complete history. In the current backend response,
`count` is the number of records in that page rather than a total result count,
so the frontend does not use it to claim that a complete historical period has
been downloaded. A future complete-history contract should expose `has_more`,
`total_count`, or an equivalent explicit completion signal.

## Timestamp policy

Historical timestamps are currently timezone-naive strings. The frontend keeps
their calendar fields unchanged and uses deterministic calendar arithmetic for
comparison and query boundaries. It does not silently assign UTC or the
browser's local timezone.

A future explicit timezone policy should define:

1. the source timezone or an offset-bearing wire format;
2. a migration for stored historical rows and API filters;
3. display conversion rules separate from persistence/query semantics; and
4. how tariff schedules and daylight-saving transitions are evaluated.

## Analytical presentation contract

Presentation components use explicit typed states:

- `loading`
- `empty`
- `unavailable`
- `insufficient-history`
- `error`
- `available`

An unavailable or insufficient state is evidence that a result cannot be
produced. It is not a normal result and must not be rendered as zero, “no
anomaly,” or fabricated savings.

Backend mode currently uses the same explicit unavailable treatment for
settings because authentication and server-side settings contracts are not
available. CSV/demo settings remain local and continue to support the existing
demo screens.

### Business Logic analysis fields

| Capability | Required fields before display | Optional fields | Frontend rule |
|---|---|---|---|
| Costs | meter scope, timestamp/range, energy quantity, tariff identifier or rate, currency, tariff validity context | calculated cost, tariff band, source/evidence | Show unavailable when tariff context is absent; do not infer tariff timezone. |
| Emissions | meter scope, timestamp/range, energy or grid-import quantity, emission-factor identifier/version, unit | calculated emissions, factor source, evidence | Show unavailable when the factor/context is absent. |
| Threshold alerts | stable alert identity, meter identity, observation time/range, severity, threshold/category, message | acknowledgement state, resolution time, evidence | Keep threshold alerts separate from AI/statistical anomalies. |
| AI/statistical anomalies | stable result identity, meter identity, observation timestamp, analysis interval, result status, anomaly type/evidence | score, model/version, confidence, explanation | Do not classify insufficient or unanalysed observations as normal. |
| Recommendations | stable recommendation identity, meter scope, generated time, action, rationale/evidence, status | estimated savings, currency, confidence, expiration | Do not display a recommendation without its required context. |
| Reports | report identity or request identity, meter scope, period, status, content type, download reference | generation time, evidence/coverage metadata, error detail | Durable jobs and public endpoints are backend responsibilities. |
| Progress/evidence | status, observed period, coverage/observation counts, insufficiency reason | data-quality flags, gaps, duplicate counts, model metadata | Preserve incomplete-history and unavailable states. |
| Measurement metadata | measurement interval and timestamp precision, with explicit semantics | publishing cadence, aggregation interval | Never infer physical coverage from publishing cadence or row count. |

`POST /api/v1/analysis` returns one result per requested meter. The frontend
uses `analysis_status`, source/analyzed counts, interval lists, coverage
seconds/ratios, window counts, and the selected aggregation interval to label
results. `cost` and `carbon` are displayed only when non-null and their status
is `available`. Threshold alerts are read-only and preserve their stable IDs;
they are not AI anomalies. The root `ai_analysis_mode` is null when AI was not
requested; AI requests use `retrospective_batch` or `live_causal` and require
`aggregation_interval_seconds: 3600`.

Analytical result responses should include their meter grouping and selected
aggregation interval. A multi-meter aggregate must not be interpreted as each
meter's individual average or peak.

### AI analysis fields

When requested, each meter result exposes `ai_status`, an optional
`ai_status_reason`, and `ai_analysis`. The frontend preserves these states:

- `complete`: complete hourly inputs were evaluated;
- `incomplete_coverage`: returned AI values cover only complete hourly inputs;
- `insufficient_history`: no reliable baseline was available, so observations
  are not presented as normal;
- `empty`: no matching input exists; and
- `unavailable_context`: the backend could not map the selected telemetry.

AI output is explicitly hourly (`analysis_interval_seconds: 3600`) while
`source_interval_seconds` remains the persisted 900- or 3600-second measurement
interval. Retrospective batch output may include hourly profiles, wastage,
load-shifting scenarios, recommendations, findings, and AI alerts. Live causal
output is limited to chronological anomaly/spike results and does not expose
retrospective recommendations or load-shifting scenarios.

Findings carry `finding_id`, `finding_type`, meter, timestamp, and observed
hourly energy. AI alerts carry `alert_id`, `alert_source: "ai_engine"`, mode,
severity, timestamp, and message. Business Logic threshold alerts remain in
the separate `alerts` array with `alert_source:
"business_logic_threshold"`; their counts are never combined with AI counts.

Recommendations display only backend-provided messages and optional
`potential_savings_kwh` or `peak_reduction_percentage` values. The browser does
not calculate savings, costs, emissions, anomaly counts, or recommendations.

## Alerts, anomalies, and recommendations

Threshold alerts are deterministic Business Logic events. AI/statistical
anomalies and AI alerts are analytical results. They have separate types,
identifiers, counts, filters, and evidence. The frontend must not combine their
counts or label one as the other. Alert lifecycle actions, notifications, and
acknowledgement are not implemented because no backend contract provides them.

Recommendations must carry the context used to calculate them. In particular,
cost or savings values require an explicit tariff/currency context, and
emissions values require an explicit carbon-factor context. Missing context
means unavailable, not zero.

## Reports

Backend mode sends `POST /api/v1/reports` with 1–10 distinct meter IDs, a naive
half-open `[start, end)` range, and `format: "pdf"` or `"csv"`. The backend
rejects selections matching more than 10,000 readings rather than truncating
them. PDF downloads are energy summaries; CSV downloads are bounded telemetry
exports. The server-provided `Content-Disposition` filename is used for the
browser download. AI findings and recommendations are not included in either
format. CSV/demo mode continues to use its local report implementation.

## Published backend documentation discrepancies

The published runtime/OpenAPI contracts use `interval_seconds`, while one
older section of `docs/frontend-analytics-integration.md` still refers to
`measurement_interval_seconds` and says interval metadata is not exposed.
`contracts/websocket.md` also contains an outdated statement describing
telemetry storage as in-memory, which conflicts with the persistent
consolidation implementation. The frontend follows the actual OpenAPI,
REST, WebSocket payload, and analysis response shapes. Backend documentation
was not modified in this frontend change.

## Remaining backend contract decisions

Before enabling analytical screens in backend mode, the backend team must
document:

1. the timezone policy for historical data and tariff schedules;
2. cost semantics, tariff versioning, currency, and whether costs are stored or
   calculated;
3. carbon-factor semantics, source/version, units, and grid import/export
   treatment;
4. authentication and authorization behavior; and
5. complete-history query semantics when the requested period exceeds the
    bounded visualization horizon.
