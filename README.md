# SmartEGrid — Data & Database Prototype (Group 4.3)

Simulated smart-meter data pipeline, cleaned dataset, and SQLite prototype database for the **Adaptive Smart Energy Grid Monitoring System**.

## Repository Files
- **`setup_prototype.py`** — Generates 7 days of simulated hourly readings (336 rows across `Home-Meter-1` and `Office-Meter-1`), injects 2 anomalous usage spikes and 2 invalid readings (`-1.0` and `NaN`) for validation testing, exports `cleaned_readings.csv`, and builds `smartegrid.db`.
- **`cleaned_readings.csv`** — Cleaned 336-row CSV dataset with validity flags (`is_valid`).
- **`smartegrid.db`** — SQLite database containing 3 tables (`meters`, `energy_readings`, `alerts`).
- **`view_db.py`** — Graphical database viewer and Matplotlib consumption chart (`python view_db.py`).

## Quick Start
1. **Inspect visually (table viewer + consumption chart):**
   ```bash
   python view_db.py