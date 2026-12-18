# SmartEGrid frontend analytics integration requirements

This document describes the frontend boundary for future analytical APIs. It
does not define new backend endpoints and does not authorize the dashboard to
calculate Business Logic or AI results in the browser.

## Current implementation boundary

Backend mode currently consumes only the documented telemetry and summary
interfaces:

- `GET /health`
- `GET /api/v1/meters`
- `GET /api/v1/meters/{meter_id}`
- `GET /api/v1/meters/latest`
- paginated `GET /api/v1/readings`
- `GET /api/v1/summary`
- `WS /ws/live` with the existing `telemetry.updated` version `1.0` envelope

The dashboard does not call undocumented alert, recommendation, report, or AI
endpoints. In backend mode those screens show an explicit unavailable state.
CSV/demo mode retains its existing browser-local demonstrations.

## Data flow and ownership

```text
REST/WebSocket telemetry
        |
        v
runtime validation -> latest-by-meter state
                    -> timestamp-bounded history-by-meter state
                    -> charts and nullable telemetry metrics

REST summary -------------------------------> authoritative aggregate metrics
future analytical APIs ---------------------> typed presentation adapters
```

The frontend owns transport validation, deduplication, ordering, bounded chart
retention, and presentation state. The backend remains authoritative for
persisted history, summaries, costs, emissions, alerts, recommendations, AI
results, and reports.

Latest readings are retained independently from chart history. A bounded chart
history must never be used to replace a server-side full-period summary.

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
- `measurement_interval_seconds`

Optional fields are not assumed to be present in the current REST or WebSocket
payloads. Missing fields remain `undefined`/`null`; the frontend does not
replace unavailable analytical values with zero.

## Interval semantics

These are separate concepts:

1. **Measurement interval** — the source observation coverage, such as 900 or
   3600 seconds. It is currently not exposed by the backend ProcessedReading
   contract. The frontend can use explicit `measurement_interval_seconds` when
   it is later documented and supports both 900 and 3600 seconds.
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

When a regular 900- or 3600-second cadence can be established from explicit
metadata or regular supported timestamps, the chart breaks its line across a
missing observation. Irregular spacing is left unknown; it is not assigned a
default interval. Current backend payloads have no interval metadata, so the
frontend cannot prove gaps for those payloads until the contract is extended.

## Temporal query boundaries

The backend uses half-open ranges:

```text
start <= timestamp < end
```

The dashboard preserves this interpretation. For a visualization query, the
start is the latest timestamp for that meter minus the configured horizon. The
end is the exact latest timestamp plus one second, matching the current API
timestamp precision. This is only an inclusion boundary for the timestamp; it
does not claim that the latest observation's complete physical measurement
interval is covered.

If the backend changes timestamp precision or exposes interval metadata, the
upper-bound helper must be updated with that documented precision. The frontend
must not add an assumed 15-minute or 60-minute duration to a latest reading.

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

### Required and optional future fields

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

Analytical result responses should include their meter grouping and selected
aggregation interval. A multi-meter aggregate must not be interpreted as each
meter's individual average or peak.

## Alerts, anomalies, and recommendations

Threshold alerts are deterministic Business Logic events. AI/statistical
anomalies are analytical results. They must have separate types, identifiers,
counts, filters, and evidence. The frontend must not combine their counts or
label one as the other.

Recommendations must carry the context used to calculate them. In particular,
cost or savings values require an explicit tariff/currency context, and
emissions values require an explicit carbon-factor context. Missing context
means unavailable, not zero.

## Reports

The current dashboard's CSV/PDF reports are demo-only and operate on local CSV
history. Backend report integration remains pending a documented contract for
scope, period, status, generation, download, and evidence metadata. No browser
report calculation should be presented as a backend analytical report.

## Outstanding backend contract decisions

Before enabling analytical screens in backend mode, the backend team must
document:

1. the measurement interval field name, allowed values, and timestamp precision;
2. whether timestamps describe interval starts, interval ends, or point
   observations;
3. the timezone policy for historical data and tariff schedules;
4. cost semantics, tariff versioning, currency, and whether costs are stored or
   calculated;
5. carbon-factor semantics, source/version, units, and grid import/export
   treatment;
6. threshold-alert versus AI-anomaly schemas and lifecycle operations;
7. recommendation evidence, savings assumptions, and status transitions;
8. report request/download behavior and whether generation is synchronous;
9. analysis progress and insufficient-evidence semantics; and
10. complete-history query semantics when the requested period exceeds the
    bounded visualization horizon.
