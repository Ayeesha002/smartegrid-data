import pandas as pd


def generate_alerts(results):

    alerts = []

    results = results.copy()

    results["timestamp"] = pd.to_datetime(
        results["timestamp"]
    )

    results = results.sort_values("timestamp")

    # Rule 1: Abnormal spikes outside wastage events
    spikes = results[
        results["abnormal_spike"]
        & ~results["wastage"]
    ]

    for _, row in spikes.iterrows():

        severity = (
            "HIGH"
            if row["energy_change"] >= 5
            else "MEDIUM"
        )

        alerts.append({
            "type": "Abnormal Spike",
            "severity": severity,
            "timestamp": row["timestamp"].isoformat(),
            "energy_kwh": float(row["energy_kwh"]),
            "previous_usage": float(row["previous_usage"]),
            "message": (
                f"Energy consumption increased from "
                f"{row['previous_usage']:.2f} kWh to "
                f"{row['energy_kwh']:.2f} kWh."
            ),
            "action": (
                "Investigate equipment operating "
                "during this period."
            )
        })

    # Rule 2: Consolidated wastage alerts
    wastage = results[results["wastage"]]

    for event_id, group in wastage.groupby("wastage_event"):

        start_time = group["timestamp"].min()

        end_time = (
            group["timestamp"].max()
            + pd.Timedelta(hours=1)
        )

        duration = len(group)

        wasted_energy = group["wasted_kwh"].sum()

        alerts.append({
            "type": "Potential Energy Wastage",
            "severity": "MEDIUM",
            "timestamp": start_time.isoformat(),
            "end_time": end_time.isoformat(),
            "duration_hours": duration,
            "wasted_kwh": round(float(wasted_energy), 2),
            "message": (
                f"Unusual energy consumption continued "
                f"for {duration} hours while unoccupied. "
                f"Potential wastage: "
                f"{wasted_energy:.2f} kWh."
            ),
            "action": (
                "Review equipment schedules and "
                "unnecessary overnight consumption."
            )
        })

    # Rule 3: Other anomalies
    other_anomalies = results[
        results["anomaly"]
        & ~results["abnormal_spike"]
        & ~results["wastage"]
    ]

    for _, row in other_anomalies.iterrows():

        alerts.append({
            "type": "Unusual Consumption",
            "severity": "LOW",
            "timestamp": row["timestamp"].isoformat(),
            "energy_kwh": float(row["energy_kwh"]),
            "baseline_kwh": float(row["baseline"]),
            "message": (
                f"Consumption of {row['energy_kwh']:.2f} kWh "
                f"exceeded the expected baseline of "
                f"{row['baseline']:.2f} kWh."
            ),
            "action": (
                "Review energy usage during this period."
            )
        })

    # Sort alerts chronologically
    alerts.sort(key=lambda alert: alert["timestamp"])

    # Assign unique IDs within this analysis
    for index, alert in enumerate(alerts, start=1):

        alert["alert_id"] = f"ALT-{index:04d}"

    return alerts