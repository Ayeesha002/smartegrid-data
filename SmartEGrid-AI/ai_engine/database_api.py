"""Run from SmartEGrid-AI with python -m uvicorn database_api:app --port 8001."""
import os
import sqlite3
from contextlib import closing
from pathlib import Path
import numpy as np
import pandas as pd
from fastapi import HTTPException, Query
from api import app
from ai_engine.engine import analyze_energy

DB = Path(os.environ.get("SMARTEGRID_DB", Path(__file__).resolve().parents[1] / "smartegrid.db"))

def query(sql, params=()):
    try:
        with closing(sqlite3.connect(DB.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            return db.execute(sql, params).fetchall()
    except sqlite3.Error as exc:
        raise HTTPException(503, "Check smartegrid.db and the energy_readings_full table.") from exc

@app.get("/api/ai/meters", tags=["Database"])
def meters():
    rows = query("""SELECT meter_id, building_type, count(*) FROM energy_readings_full
                    GROUP BY meter_id, building_type ORDER BY meter_id""")
    return [dict(meter_id=m, building_type=b, intervals=n) for m,b,n in rows]

def hourly(meter_id):
    rows = query("""SELECT timestamp, energy_kwh, occupancy FROM energy_readings_full
                    WHERE meter_id = ? ORDER BY timestamp""", (meter_id,))
    if not rows:
        raise HTTPException(404, "Unknown meter ID")
    df = pd.DataFrame(rows, columns=["timestamp","energy_kwh","occupied"])
    t = pd.to_datetime(df.timestamp, errors="coerce")
    k = pd.to_numeric(df.energy_kwh, errors="coerce")
    if (t.isna().any() or t.duplicated().any() or (t != t.dt.floor("15min")).any()
            or not np.isfinite(k).all() or (k < 0).any()
            or not df.occupied.isin([0,1]).all()):
        raise HTTPException(422, "Invalid or duplicate quarter-hour reading")
    df["timestamp"] = t
    df["energy_kwh"] = k
    groups = df.set_index("timestamp").resample("h")
    if not groups.size().eq(4).all():
        raise HTTPException(422, "Incomplete data: expected four readings per hour")
    # Any occupied quarter prevents classifying the whole hour as empty.
    return groups.agg({"energy_kwh":"sum","occupied":"max"}).astype(
        {"occupied":bool}).reset_index()

@app.get("/api/ai/meters/{meter_id}/analysis", tags=["Database"])
def meter_analysis(meter_id: str, flexible_load: float = Query(1.0, gt=0, allow_inf_nan=False)):
    data = hourly(meter_id)
    try:
        result = analyze_energy(data, flexible_load=flexible_load)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"meter_id":meter_id, "source":"energy_readings_full",
            "simulated_flexible_kwh":flexible_load, **result}

if __name__ == "__main__":
    import json
    for meter in meters():
        result = meter_analysis(meter["meter_id"], 1.0)
        json.dumps(result, allow_nan=False)
        s = result["summary"]
        print(result["meter_id"], s["total_readings"], "hours", s["total_energy_kwh"], "kWh")
