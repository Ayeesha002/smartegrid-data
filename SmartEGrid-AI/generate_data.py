import pandas as pd
import numpy as np
from pathlib import Path

# Make the results reproducible
np.random.seed(42)

# Generate 30 days of hourly readings
timestamps = pd.date_range(
    start="2026-01-01",
    periods=720,
    freq="h"
)

data = []

for timestamp in timestamps:

    hour = timestamp.hour
    weekday = timestamp.weekday()

    # Simulate office occupancy
    occupied = weekday < 5 and 8 <= hour < 18

    # Normal energy consumption
    if occupied:
        energy = np.random.uniform(1.5, 3.5)
    else:
        energy = np.random.uniform(0.1, 0.5)

    # Simulate recurring peak hours
    if occupied and 12 <= hour <= 14:
        energy += 1.5

    # Simulate unexpected energy spikes
    if timestamp.day in [10, 20, 25] and hour == 19:
        energy = np.random.uniform(8, 12)

    # Simulate energy wastage
    if timestamp.day in [5, 15, 22] and 1 <= hour <= 4:
        energy = np.random.uniform(3, 5)

    # Simulate temperature
    temperature = np.random.uniform(16, 30)

    data.append({
        "timestamp": timestamp,
        "energy_kwh": round(energy, 2),
        "occupied": occupied,
        "temperature": round(temperature, 2)
    })

# Convert to a DataFrame
df = pd.DataFrame(data)

# Save the dataset
Path("data").mkdir(exist_ok=True)

df.to_csv("data/energy_data.csv", index=False)

print("Dataset generated successfully!")
print("Total records:", len(df))
print(df.head(10))