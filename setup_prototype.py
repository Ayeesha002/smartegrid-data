import sqlite3
import numpy as np
import pandas as pd
from datetime import datetime

# 1. Generate 7 days of hourly readings for 2 virtual meters
np.random.seed(42)
timestamps = pd.date_range(
    end=datetime.now().replace(minute=0, second=0, microsecond=0),
    periods=168,
    freq="h"
)

rows = []
for meter_id, base_load in [(1, 0.8), (2, 2.5)]:
    for ts in timestamps:
        factor = 1.6 if 8 <= ts.hour <= 20 else 0.6
        kwh = round(base_load * factor + np.random.normal(0, 0.15), 3)
        rows.append({"meter_id": meter_id, "timestamp": str(ts), "kwh": max(kwh, 0.05)})

df = pd.DataFrame(rows)

# 2. Inject 2 spikes + 2 bad rows to demonstrate cleaning & anomaly detection
df.loc[50, "kwh"] = 9.8
df.loc[220, "kwh"] = 18.5
df.loc[10, "kwh"] = -1.0
df.loc[100, "kwh"] = np.nan

# 3. Clean & flag
df = df.drop_duplicates(subset=["meter_id", "timestamp"]).copy()
df["is_valid"] = df["kwh"].notna() & (df["kwh"] >= 0)
df.to_csv("cleaned_readings.csv", index=False)

# 4. Create SQLite prototype database & load data
conn = sqlite3.connect("smartegrid.db")
cur = conn.cursor()

cur.executescript("""
DROP TABLE IF EXISTS alerts;
DROP TABLE IF EXISTS energy_readings;
DROP TABLE IF EXISTS meters;

CREATE TABLE meters (
    id INTEGER PRIMARY KEY,
    meter_name TEXT NOT NULL,
    location_type TEXT NOT NULL
);

CREATE TABLE energy_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meter_id INTEGER REFERENCES meters(id),
    timestamp TEXT NOT NULL,
    kwh REAL,
    is_valid INTEGER NOT NULL
);

CREATE TABLE alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meter_id INTEGER REFERENCES meters(id),
    timestamp TEXT NOT NULL,
    message TEXT NOT NULL
);

INSERT INTO meters (id, meter_name, location_type) VALUES
    (1, 'Home-Meter-1', 'home'),
    (2, 'Office-Meter-1', 'office');
""")

df.to_sql("energy_readings", conn, if_exists="append", index=False)
conn.commit()
conn.close()

print("Prototype ready! Created cleaned_readings.csv and smartegrid.db")