import os
import sqlite3
import pandas as pd

src = r"C:\Users\hp\Desktop\New folder\SmartEGrid_Complete_Dataset"
os.makedirs("reference_data", exist_ok=True)

# 1. Copy the 4 small full lookup/metadata tables into reference_data/
small_files = [
    "building_metadata.csv",
    "tariff_schedule.csv",
    "recommendation_rules.csv",
    "equipment_inventory.csv",
]
tables = {}
for fname in small_files:
    df = pd.read_csv(os.path.join(src, fname))
    df.to_csv(os.path.join("reference_data", fname), index=False)
    tables[fname.replace(".csv", "")] = df

# 2. Extract 7-day slice (2026-01-01 to 2026-01-07) of carbon factors & energy readings
carbon = pd.read_csv(os.path.join(src, "carbon_emission_factors.csv"))
carbon_7d = carbon[carbon["timestamp"] < "2026-01-08 00:00:00"].copy()
carbon_7d.to_csv(os.path.join("reference_data", "carbon_emission_factors_7d.csv"), index=False)
tables["carbon_emission_factors"] = carbon_7d

readings = pd.read_csv(os.path.join(src, "energy_readings.csv"))
readings_7d = readings[readings["timestamp"] < "2026-01-08 00:00:00"].copy()
readings_7d["battery_soc_kwh"] = readings_7d["battery_soc_kwh"].fillna(0.0)
readings_7d.to_csv(os.path.join("reference_data", "energy_readings_7d.csv"), index=False)
tables["energy_readings_full"] = readings_7d

# 3. Save all 6 tables into smartegrid.db alongside existing tables
conn = sqlite3.connect("smartegrid.db")
for table_name, df in tables.items():
    df.to_sql(table_name, conn, if_exists="replace", index=False)
conn.close()

print("Done! Extracted reference_data/ and updated smartegrid.db:")
for name, df in tables.items():
    print(f" - {name}: {len(df)} rows")