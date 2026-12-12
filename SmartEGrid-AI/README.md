# SmartEGrid AI Engine

SmartEGrid analyses hourly electricity use for one office at a time. It flags unexpected consumption, groups possible waste into incidents and simulates moving a flexible task to a quieter hour. The Python package uses written rules and rolling statistics. It requires no model training.

## Run locally

From the repository root in Windows PowerShell, use Python 3.13 for the demonstrated setup.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe run_engine.py
.\.venv\Scripts\python.exe -m uvicorn api:app --reload --port 8001
```

The tests and demo expect the synthetic fixture at `data/energy_data.csv`. If missing, run `.\.venv\Scripts\python.exe generate_data.py` before testing. The generator overwrites that path. Keep real meter data separate and out of Git.

Open [Swagger UI](http://127.0.0.1:8001/docs). Stop the server with Ctrl+C. For offline use, `run_engine.py` writes `data/complete_analysis.json`. The original `main.py` prints individual reports.

## Backend integration

For an existing Python service, install the dependencies and make the entire `ai_engine/` package available. Pass a DataFrame or a list of dictionaries.

```python
import pandas as pd
from ai_engine.engine import analyze_energy

rows = pd.read_csv("data/energy_data.csv")
analysis = analyze_energy(rows, flexible_load=1.0)
print(analysis["summary"])
```

To reuse the HTTP routes, keep `api.py` alongside the package and register its router once in the existing FastAPI app.

```python
from api import router as energy_router

app.include_router(energy_router)
```

The router includes both analysis and demo routes. The host app controls authentication and CORS. The standalone service is for local development and has no authentication.

## HTTP interface

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | Standalone service health |
| GET | `/api/ai/demo` | Analyse the synthetic CSV |
| POST | `/api/ai/analyze` | Analyse the supplied history |

Send JSON containing 1–10,000 readings from a single meter. Each timestamp starts a one-hour interval. Use unique, timezone-free timestamps on the hour in a consistent time basis. Resolve daylight-saving duplicates upstream. Supply interval energy in nonnegative kWh, a Boolean occupancy value and optionally a numeric temperature. Temperature currently has no effect on decisions.

Each request is independent. Include history with every call. The optional positive `flexible_load` defaults to 1.0 kWh and represents one movable task already included in the source hour.

### Example POST body

```json
{
  "readings": [
    {"timestamp":"2026-01-01T19:00:00","energy_kwh":0.4,"occupied":false},
    {"timestamp":"2026-01-02T19:00:00","energy_kwh":0.3,"occupied":false},
    {"timestamp":"2026-01-03T19:00:00","energy_kwh":0.3,"occupied":false},
    {"timestamp":"2026-01-04T18:00:00","energy_kwh":0.3,"occupied":false},
    {"timestamp":"2026-01-04T19:00:00","energy_kwh":9.5,"occupied":false}
  ],
  "flexible_load": 1.0
}
```

Expected response excerpt for HTTP 200

```json
{
  "status": "success",
  "summary": {
    "total_readings": 5,
    "total_energy_kwh": 10.8,
    "total_anomalies": 1,
    "abnormal_spikes": 1,
    "wastage_events": 0
  },
  "hourly_profile": [],
  "load_shifting": null
}
```

HTTP 422 indicates a rejected request. Inspect `detail` for field errors or a message such as `Duplicate timestamps detected.`

## Dashboard fields

| Field | Display guidance |
| --- | --- |
| summary | Totals, event counts and potential waste percentage |
| consumption_trends | Plot actual usage and baseline. A null baseline means insufficient history. |
| daily_trends | Sum of available intervals per day. Missing hours can produce partial totals. |
| hourly_profile | Occupied-hour means, medians, counts and classifications |
| load_shifting | Suggested transfer and simulated peak change. Hide the card when null. |
| recommendations | Category, priority and suggested action |
| alerts | Timestamped incidents with severity. IDs apply only within one response. |

## Decision rules

- **Anomaly** — Compare with the last 3–14 prior observations at the same hour and occupancy status. For median m and median absolute deviation MAD, flag usage above `m + max(3 × MAD, 0.5 × m, 0.5 kWh)`.
- **Spike** — Require consecutive hours, unchanged occupancy, an increase of at least 2 kWh and at least double the previous usage, allowing a zero starting value. An abnormal spike also exceeds the historical threshold.
- **Possible waste** — Group at least two consecutive unoccupied anomalous hours. Sum usage above baseline. Essential loads may explain the excess.
- **Peak hours** — Use non-anomalous occupied readings with at least three observations per hour. Compare hourly medians with the 30th and 70th percentiles. Equal thresholds leave all hours normal.
- **Load shifting** — Simulate each peak-to-low transfer and keep the largest overall peak reduction. Total energy stays constant. Confirm equipment availability before acting.
- **Recommendations and alerts** — Potential waste above 5% receives high recommendation priority. Each waste episode gets one medium alert. Separate abnormal spikes of at least 5 kWh increase receive high severity. Other abnormal spikes receive medium severity and remaining anomalies receive low severity.

## Demo and limitations

The 30-day synthetic run yielded 720 readings, 15 anomalies, 6 alerts and 4 recommendations. Estimated excess was 45.10 of 885.34 kWh. Moving 1 kWh from 13:00 to 09:00 lowered the simulated maximum hourly median from 4.30 to 4.08 kWh (5.12%). This is a scheduling scenario, not measured savings.

The initial 12 tests cover the simulated fixture and selected edge cases. Recalibrate thresholds against real readings, verify meter units and confirm flexible equipment schedules before using the recommendations operationally.
