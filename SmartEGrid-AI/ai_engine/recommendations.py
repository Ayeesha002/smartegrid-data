def generate_recommendations(results, hourly_profile, load_shift):

    recommendations = []

    # Calculate energy statistics
    total_energy = results["energy_kwh"].sum()
    total_wasted = results["wasted_kwh"].sum()

    wastage_percentage = (
        (total_wasted / total_energy) * 100
        if total_energy > 0 else 0
    )

    # Extract detected events
    abnormal_spikes = results[results["abnormal_spike"]]

    anomalies = results[results["anomaly"]]

    wastage_events = results["wastage_event"].nunique()

    peak_hours = hourly_profile[
        hourly_profile["classification"] == "PEAK"
    ]

    # Rule 1: Energy wastage
    if total_wasted > 0:

        priority = (
            "HIGH" if wastage_percentage > 5 else "MEDIUM"
        )

        recommendations.append({
            "category": "Energy Wastage",
            "priority": priority,
            "message": (
                f"Detected {wastage_events} potential wastage events "
                f"accounting for {total_wasted:.2f} kWh "
                f"({wastage_percentage:.2f}% of consumption). "
                "Review equipment operating during unoccupied hours."
            ),
            "potential_savings_kwh": round(
                float(total_wasted), 2
            )
        })

    # Rule 2: Abnormal spikes
    if len(abnormal_spikes) > 0:

        recommendations.append({
            "category": "Abnormal Spikes",
            "priority": "HIGH",
            "message": (
                f"Detected {len(abnormal_spikes)} abnormal "
                "energy increases. Review equipment start times "
                "and investigate unexpected consumption."
            )
        })

    # Rule 3: Other anomalies
    other_anomalies = results[
        results["anomaly"]
        & ~results["abnormal_spike"]
        & ~results["wastage"]
    ]

    if len(other_anomalies) > 0:

        recommendations.append({
            "category": "Unusual Consumption",
            "priority": "MEDIUM",
            "message": (
                f"Found {len(other_anomalies)} additional unusual "
                "energy readings. Review the corresponding "
                "equipment activity."
            )
        })

    # Rule 4: Load shifting
    if load_shift:

        recommendations.append({
            "category": "Load Shifting",
            "priority": "MEDIUM",
            "message": (
                f"Consider moving {load_shift['shifted_kwh']} kWh "
                f"of flexible consumption from "
                f"{load_shift['from_hour']:02d}:00 to "
                f"{load_shift['to_hour']:02d}:00. "
                f"This could reduce peak demand by "
                f"{load_shift['reduction_percentage']}%."
            ),
            "peak_reduction_percentage": (
                load_shift["reduction_percentage"]
            )
        })

    # Rule 5: Peak consumption
    if not peak_hours.empty:

        hours = ", ".join(
            f"{int(hour):02d}:00"
            for hour in peak_hours["hour"]
        )

        recommendations.append({
            "category": "Peak Consumption",
            "priority": "MEDIUM",
            "message": (
                f"Your recurring peak hours are {hours}. "
                "Avoid scheduling additional flexible equipment "
                "during these periods."
            )
        })

    # Rule 6: Insufficient historical data
    if results["baseline"].notna().sum() == 0:

        recommendations.append({
            "category": "Insufficient Data",
            "priority": "LOW",
            "message": (
                "More historical readings are required "
                "to establish normal consumption patterns."
            )
        })

    # Rule 7: Positive feedback
    elif len(anomalies) == 0 and total_wasted == 0:

        recommendations.append({
            "category": "Energy Efficiency",
            "priority": "LOW",
            "message": (
                "No unusual energy consumption was detected "
                "in the readings with established baselines. "
                "Continue monitoring your consumption."
            )
        })

    return recommendations