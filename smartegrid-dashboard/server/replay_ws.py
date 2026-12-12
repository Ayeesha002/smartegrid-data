"""Minimal FastAPI WebSocket that replays energy_readings_7d.csv as live data.
Lets the React app run in 'ws' mode before the real backend (MQTT -> PostgreSQL -> FastAPI) is ready.
Run:  pip install fastapi uvicorn pandas  &&  uvicorn replay_ws:app --reload --port 8000
"""
import asyncio, json
import pandas as pd
from fastapi import FastAPI, WebSocket

app = FastAPI()
COLS = ["timestamp", "meter_id", "building_type", "power_w", "energy_kwh", "tariff_band", "estimated_cost_eur",
        "anomaly", "anomaly_type", "solar_generation_kwh", "grid_emissions_kg_co2e"]
df = pd.read_csv("../public/data/energy_readings_7d.csv")[COLS]
batches = [g.to_dict("records") for _, g in df.groupby("timestamp", sort=True)]

@app.websocket("/ws/live")
async def live(ws: WebSocket):
    await ws.accept()
    i = 0
    while True:  # one 15-minute timestamp per second, all meters at once
        await ws.send_text(json.dumps(batches[i % len(batches)]))
        i += 1
        await asyncio.sleep(1)
