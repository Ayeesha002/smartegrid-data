import pandas as pd
import pytest

from ai_engine.anomaly_detection import detect_anomalies
from ai_engine.spike_detection import detect_spikes
from ai_engine.wastage_detection import detect_wastage
from ai_engine.peak_detection import detect_peak_hours
from ai_engine.load_shifting import recommend_load_shifting
from ai_engine.recommendations import generate_recommendations
from ai_engine.alerts import generate_alerts


# Prepare sample data for testing
@pytest.fixture
def results():

    df = pd.read_csv("data/energy_data.csv")

    df = detect_anomalies(df)
    df = detect_spikes(df)
    df = detect_wastage(df)

    return df


# Test 1: Dataset size
def test_dataset_size(results):

    assert len(results) == 720


# Test 2: Anomaly detection
def test_anomaly_detection(results):

    anomalies = results[results["anomaly"]]

    assert len(anomalies) == 15


# Test 3: Spike detection
def test_spike_detection(results):

    spikes = results[results["abnormal_spike"]]

    assert len(spikes) == 6


# Test 4: Wastage detection
def test_wastage_detection(results):

    wastage = results[results["wastage"]]

    assert len(wastage) == 12

    assert wastage["wastage_event"].nunique() == 3


# Test 5: Wasted energy calculation
def test_wasted_energy(results):

    total_wasted = results["wasted_kwh"].sum()

    assert total_wasted == pytest.approx(45.10, abs=0.01)


# Test 6: Peak-hour detection
def test_peak_detection(results):

    profile = detect_peak_hours(results)

    peaks = profile[
        profile["classification"] == "PEAK"
    ]

    assert set(peaks["hour"]) == {12, 13, 14}


# Test 7: Load shifting
def test_load_shifting(results):

    profile = detect_peak_hours(results)

    shift = recommend_load_shifting(
        profile,
        flexible_load=1.0
    )

    assert shift is not None

    assert shift["from_hour"] == 13

    assert shift["to_hour"] in [9, 10, 11]

    assert shift["new_peak"] < shift["original_peak"]


# Test 8: Adaptive recommendations
def test_recommendations(results):

    profile = detect_peak_hours(results)

    shift = recommend_load_shifting(profile)

    recommendations = generate_recommendations(
        results,
        profile,
        shift
    )

    assert len(recommendations) == 4

    for recommendation in recommendations:

        assert "category" in recommendation
        assert "priority" in recommendation
        assert "message" in recommendation


# Test 9: Intelligent alerts
def test_alerts(results):

    alerts = generate_alerts(results)

    assert len(alerts) == 6

    high = [
        alert for alert in alerts
        if alert["severity"] == "HIGH"
    ]

    assert len(high) == 3


# Test 10: No duplicate alert IDs
def test_unique_alert_ids(results):

    alerts = generate_alerts(results)

    ids = [alert["alert_id"] for alert in alerts]

    assert len(ids) == len(set(ids))


# Test 11: Invalid flexible load
def test_invalid_load(results):

    profile = detect_peak_hours(results)

    with pytest.raises(ValueError):

        recommend_load_shifting(
            profile,
            flexible_load=-1
        )


# Test 12: Normal consumption
def test_normal_consumption():

    df = pd.DataFrame({
        "timestamp": pd.date_range(
            start="2026-01-01",
            periods=120,
            freq="h"
        ),
        "energy_kwh": [2.0] * 120,
        "occupied": [True] * 120
    })

    results = detect_anomalies(df)

    assert results["anomaly"].sum() == 0