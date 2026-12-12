import json
import pandas as pd
import numpy as np

from .anomaly_detection import detect_anomalies
from .spike_detection import detect_spikes
from .wastage_detection import detect_wastage
from .peak_detection import detect_peak_hours
from .load_shifting import recommend_load_shifting
from .recommendations import generate_recommendations
from .alerts import generate_alerts


def analyze_energy(energy_data, flexible_load=1.0):

    # Convert incoming data into a DataFrame
    df = pd.DataFrame(energy_data).copy()

    # Required input columns
    required_columns = [
        "timestamp",
        "energy_kwh",
        "occupied"
    ]

    # Check for empty data
    if df.empty:
        raise ValueError("Energy dataset cannot be empty.")

    # Validate required columns
    for column in required_columns:

        if column not in df.columns:
            raise ValueError(f"Missing column: {column}")

    # Check for missing values
    if df[required_columns].isnull().any().any():
        raise ValueError("Required fields contain missing values.")

    # Convert data types
    df["timestamp"] = pd.to_datetime(
        df["timestamp"],
        errors="raise"
    )

    df["energy_kwh"] = pd.to_numeric(
        df["energy_kwh"],
        errors="raise"
    )

    # Validate energy readings
    if not np.isfinite(df["energy_kwh"]).all():
        raise ValueError("Energy values must be finite.")

    if (df["energy_kwh"] < 0).any():
        raise ValueError("Energy cannot be negative.")

    # Validate occupancy
    if not df["occupied"].map(
        lambda value: isinstance(value, (bool, np.bool_))
    ).all():
        raise ValueError("Occupied must contain boolean values.")

    # Prevent duplicate timestamps
    if df["timestamp"].duplicated().any():
        raise ValueError("Duplicate timestamps detected.")

    # Require hourly readings
    if (df["timestamp"] != df["timestamp"].dt.floor("h")).any():
        raise ValueError("Readings must start on the hour.")

    # Sort readings
    df = df.sort_values("timestamp").reset_index(drop=True)

    # Run detection algorithms
    results = detect_anomalies(df)
    results = detect_spikes(results)
    results = detect_wastage(results)

    # Identify consumption patterns
    hourly_profile = detect_peak_hours(results)

    # Run optimization
    load_shift = recommend_load_shifting(
        hourly_profile,
        flexible_load=flexible_load
    )

    # Generate recommendations
    recommendations = generate_recommendations(
        results,
        hourly_profile,
        load_shift
    )

    # Generate intelligent alerts
    alerts = generate_alerts(results)

    # Calculate energy statistics
    total_energy = float(results["energy_kwh"].sum())
    total_wasted = float(results["wasted_kwh"].sum())

    wastage_percentage = (
        (total_wasted / total_energy) * 100
        if total_energy > 0 else 0
    )

    # Calculate daily consumption trends
    daily_trends = (
        results.groupby(
            results["timestamp"].dt.strftime("%Y-%m-%d")
        )["energy_kwh"]
        .sum()
        .round(2)
        .reset_index()
        .rename(columns={"timestamp": "date"})
    )

    # Prepare hourly consumption trends
    consumption_trends = results[
        [
            "timestamp",
            "energy_kwh",
            "occupied",
            "baseline",
            "anomaly",
            "abnormal_spike",
            "wastage"
        ]
    ].copy()

    # Prepare JSON-compatible response
    response = {

        "status": "success",

        "summary": {
            "total_readings": len(results),
            "total_energy_kwh": round(total_energy, 2),
            "total_anomalies": int(results["anomaly"].sum()),
            "total_spikes": int(results["spike"].sum()),
            "abnormal_spikes": int(
                results["abnormal_spike"].sum()
            ),
            "normal_peaks": int(
                results["normal_peak"].sum()
            ),
            "wastage_events": int(
                results["wastage_event"].nunique()
            ),
            "wastage_hours": int(results["wastage"].sum()),
            "potential_wasted_kwh": round(total_wasted, 2),
            "wastage_percentage": round(
                wastage_percentage, 2
            ),
            "total_alerts": len(alerts),
            "total_recommendations": len(recommendations)
        },

        "hourly_profile": hourly_profile.to_dict(
            orient="records"
        ),

        "daily_trends": daily_trends.to_dict(
            orient="records"
        ),

        "consumption_trends": json.loads(
            consumption_trends.to_json(
                orient="records",
                date_format="iso"
            )
        ),

        "load_shifting": load_shift,

        "recommendations": recommendations,

        "alerts": alerts
    }

    return response