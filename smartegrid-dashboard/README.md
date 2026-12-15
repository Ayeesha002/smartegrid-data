# SmartEGrid dashboard

React dashboard for live energy telemetry, with a browser CSV replay for demos and an integration mode for the SmartEGrid FastAPI backend.

## Run

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`.

## Data source

The checked-in `.env` uses backend mode:

```dotenv
VITE_DATA_SOURCE=ws
VITE_API_BASE_URL=http://localhost:8000/api/v1
VITE_WS_URL=ws://localhost:8000/ws/live
```

Use `VITE_DATA_SOURCE=backend` or the backward-compatible `VITE_DATA_SOURCE=ws` for integrated backend mode. Use `VITE_DATA_SOURCE=csv` for the independent browser demo. Backend mode uses:

- `GET /health`
- `GET /api/v1/meters` and `GET /api/v1/meters/{meter_id}` through the shared client
- `GET /api/v1/meters/latest`
- paginated `GET /api/v1/readings`
- `GET /api/v1/summary`
- `WS /ws/live` with `{ "type": "telemetry.updated", "version": "1.0", "data": [...] }` messages

The WebSocket client validates the envelope, merges readings by meter and timestamp, ignores older REST snapshots, and reconnects with bounded exponential backoff. A reconnect or initial backend load triggers a REST recovery sync. Summary requests refresh every five seconds using the observed simulated timestamp range, without refetching history. Requests are cancellable and stale syncs cannot replace newer readings.

To exercise the WebSocket protocol without the team backend:

```bash
cd server
pip install fastapi uvicorn pandas
uvicorn replay_ws:app --port 8000
```

The replay server implements the WebSocket envelope only; backend REST endpoints still need to be running for the full backend-mode dashboard.

## Project structure

- `src/api/` – REST client and runtime response validation
- `src/stream/` – CSV/WebSocket sources, reconnect handling, merge state, and the live-data hook
- `src/components/LiveUsageChart.tsx` – power curve with tariff shading and anomaly dots
- `src/components/MeterLoadBars.tsx` – current load by meter
- `src/pages/` – dashboard, alerts, reports, recommendations, and settings
- `src/ux/` – browser-only demo rules, settings, report export, and local storage

The existing alerts, reports, and recommendations are deliberately available only in CSV/demo mode because their backend endpoints are not part of the current contract. Backend analytical fields such as cost, emissions, and anomaly counts remain unavailable when the API returns `null`; the UI does not invent replacement values.

After a backend reconnect, the frontend resets its in-memory readings when the recovery snapshot is empty or older than the observed session. Without a backend session identifier, a restart that happens to replay an indistinguishable timestamp range cannot be detected perfectly.

The role selector and settings are still browser-local demo controls. The role selector is not a security boundary; access control must be enforced by the backend.

## Checks

```bash
npm test
npm run build
```

`npm audit` may report vulnerabilities in the pinned development toolchain; dependency changes are outside this integration.
