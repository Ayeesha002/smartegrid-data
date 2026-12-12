import pandas as pd
import json

from ai_engine.anomaly_detection import detect_anomalies
from ai_engine.spike_detection import detect_spikes
from ai_engine.wastage_detection import detect_wastage
from ai_engine.peak_detection import detect_peak_hours
from ai_engine.load_shifting import recommend_load_shifting
from ai_engine.recommendations import generate_recommendations
from ai_engine.alerts import generate_alerts

# Load energy dataset
df = pd.read_csv("data/energy_data.csv")

# Run detection algorithms
results = detect_anomalies(df)
results = detect_spikes(results)
results = detect_wastage(results)

# Detect peak hours
hourly_profile = detect_peak_hours(results)

# Run load shifting optimization
load_shift = recommend_load_shifting(
    hourly_profile,
    flexible_load=1.0
)

# Generate adaptive recommendations
recommendations = generate_recommendations(
    results,
    hourly_profile,
    load_shift
)

# Generate intelligent alerts
alerts = generate_alerts(results)

# Extract detected events
anomalies = results[results["anomaly"]]
spikes = results[results["spike"]]
abnormal_spikes = results[results["abnormal_spike"]]
normal_peaks = results[results["normal_peak"]]
wastage = results[results["wastage"]]

# Extract peak and low hours
peak_hours = hourly_profile[
    hourly_profile["classification"] == "PEAK"
]

low_hours = hourly_profile[
    hourly_profile["classification"] == "LOW"
]

# Calculate energy statistics
total_energy = results["energy_kwh"].sum()
total_wasted = results["wasted_kwh"].sum()

wastage_percentage = (
    (total_wasted / total_energy) * 100
    if total_energy > 0 else 0
)

# Display summary
print("\nSMART ENERGY AI ENGINE")
print("=" * 50)

print("Total readings:", len(results))
print("Total anomalies:", len(anomalies))
print("Total sudden increases:", len(spikes))
print("Abnormal spikes:", len(abnormal_spikes))
print("Normal peak increases:", len(normal_peaks))

# Display wastage statistics
print("\nENERGY WASTAGE ANALYSIS")
print("=" * 50)

print("Wastage events:", wastage["wastage_event"].nunique())
print("Wastage hours:", len(wastage))
print(f"Total energy consumed: {total_energy:.2f} kWh")
print(f"Potential wasted energy: {total_wasted:.2f} kWh")
print(f"Wastage percentage: {wastage_percentage:.2f}%")

# Display hourly consumption profile
print("\nHOURLY ENERGY CONSUMPTION PROFILE")
print("=" * 50)

print(hourly_profile.to_string(index=False))

# Display peak hours
print("\nDETECTED PEAK HOURS")

for hour in peak_hours["hour"]:
    print(f"{hour:02d}:00")

# Display low consumption hours
print("\nRECOMMENDED LOW CONSUMPTION HOURS")

for hour in low_hours["hour"]:
    print(f"{hour:02d}:00")

    # Display load shifting recommendations
print("\nLOAD SHIFTING OPTIMIZATION")
print("=" * 50)

if load_shift:

    print(
        f"From: {load_shift['from_hour']:02d}:00"
    )

    print(
        f"To: {load_shift['to_hour']:02d}:00"
    )

    print(
        f"Energy shifted: {load_shift['shifted_kwh']} kWh"
    )

    print(
        f"Original peak: {load_shift['original_peak']} kWh"
    )

    print(
        f"Optimized peak: {load_shift['new_peak']} kWh"
    )

    print(
        f"Peak reduction: {load_shift['peak_reduction']} kWh"
    )

    print(
        f"Reduction percentage: "
        f"{load_shift['reduction_percentage']}%"
    )

    print("\nRECOMMENDATION:")
    print(load_shift["recommendation"])

else:
    print("No beneficial load shifting option found.")


# Display AI recommendations
print("\nADAPTIVE AI RECOMMENDATIONS")
print("=" * 50)

print("Total recommendations:", len(recommendations))

for index, recommendation in enumerate(
    recommendations, start=1
):

    print(f"\nRecommendation {index}")

    print(
        f"Category: {recommendation['category']}"
    )

    print(
        f"Priority: {recommendation['priority']}"
    )

    print(
        f"Message: {recommendation['message']}"
    )

# Save recommendations as JSON
with open(
    "data/recommendations.json",
    "w",
    encoding="utf-8"
) as file:

    json.dump(
        recommendations,
        file,
        indent=4
    )

print("\nRecommendations saved successfully!")

# Display intelligent alerts
print("\nINTELLIGENT ENERGY ALERTS")
print("=" * 50)

print("Total alerts:", len(alerts))

# Count alerts by severity
high_alerts = sum(
    1 for alert in alerts
    if alert["severity"] == "HIGH"
)

medium_alerts = sum(
    1 for alert in alerts
    if alert["severity"] == "MEDIUM"
)

low_alerts = sum(
    1 for alert in alerts
    if alert["severity"] == "LOW"
)

print("High severity:", high_alerts)
print("Medium severity:", medium_alerts)
print("Low severity:", low_alerts)

# Display individual alerts
for alert in alerts:

    print("\n" + "-" * 50)

    print(f"Alert ID: {alert['alert_id']}")
    print(f"Type: {alert['type']}")
    print(f"Severity: {alert['severity']}")
    print(f"Timestamp: {alert['timestamp']}")
    print(f"Message: {alert['message']}")
    print(f"Suggested action: {alert['action']}")

# Save alerts as JSON
with open(
    "data/alerts.json",
    "w",
    encoding="utf-8"
) as file:

    json.dump(
        alerts,
        file,
        indent=4
    )

print("\nAlerts saved successfully!")

# Save results
results.to_csv("data/ai_results.csv", index=False)

hourly_profile.to_csv(
    "data/hourly_profile.csv",
    index=False
)

print("\nResults saved successfully!")