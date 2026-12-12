# SmartEGrid – Core React app & live usage charts

No hardware needed: the 7-day CSV is replayed as "virtual smart meters" (1 second = 15 minutes of data, all 10 meters).

## Run
    npm install
    npm run dev        # open http://localhost:5173

## Data source switch (.env)
- VITE_DATA_SOURCE=csv  → replays public/data/energy_readings_7d.csv in the browser
- VITE_DATA_SOURCE=ws   → connects to VITE_WS_URL (FastAPI WebSocket)

To test ws mode before the team backend exists:
    cd server && pip install fastapi uvicorn pandas && uvicorn replay_ws:app --port 8000

## Structure
- src/types.ts                 – Reading shape (agree this JSON with the backend team)
- src/stream/sources.ts        – CsvReplaySource / WebSocketSource
- src/stream/useLiveReadings.ts – hook holding the rolling 24 h window per meter
- src/components/LiveUsageChart.tsx – power curve, peak-tariff shading, anomaly dots
- src/components/MeterLoadBars.tsx  – current load of all meters

## Stage 5B: alerts, reports, recommendations, settings (Michel)
- src/pages/                  – one file per screen (Dashboard.tsx is the 5A live view, moved out of App.tsx)
- src/ux/                     – alert rules, settings and pricing, report export, placeholder recommendations
- src/App.tsx                 – navigation and shared state

Run `npm install` again: PDF export adds jspdf and jspdf-autotable.

### What is still a stand-in
No backend was available, so these run in the browser. The endpoint names are proposals to agree with the team.

| Now | Replace with | Owner |
|---|---|---|
| Settings saved in localStorage | GET/PUT /api/v1/tariffs-schedules (plus alert thresholds) | 3A |
| Alerts worked out in the browser | GET /api/v1/alerts, PATCH /api/v1/alerts/{id}, live pushes on /ws/live | 3A / 3B |
| Reports built from the CSV | GET /api/v1/readings, POST /api/v1/reports | 3A / 3B |
| Rule-based recommendations | GET/PATCH /api/v1/recommendations | 3C |
| "Viewing as" switch | role from the login token | 6 |

The "Viewing as" switch is not security. It does not restrict which meters a user sees; the server has to enforce that.

### To raise with the team
- /ws/live currently sends an array of readings. Agree a message format for alerts too (for example {"type":"alert",...}).
- In `ws` mode, Pause closes the socket and Resume does not reconnect (src/stream/sources.ts, 5A).
- Some readings flagged "spike" or "sustained_high" in the sample CSV are very low (around 0.2 kW). Check with the data and AI leads.
- `npm audit` reports issues in the pinned Vite/esbuild versions (development server).
