import pandas as pd
import numpy as np


def detect_spikes(df):

    df = df.copy()

    df["timestamp"] = pd.to_datetime(df["timestamp"])

    df = df.sort_values("timestamp").reset_index(drop=True)

    # Get previous energy consumption
    df["previous_usage"] = df["energy_kwh"].shift(1)

    # Calculate absolute increase
    df["energy_change"] = (
        df["energy_kwh"] - df["previous_usage"]
    )

    # Calculate percentage increase
    df["percentage_change"] = (
        df["energy_change"]
        / df["previous_usage"].replace(0, np.nan)
    ) * 100

    # Check consecutive readings
    consecutive = (
        df["timestamp"].diff() == pd.Timedelta(hours=1)
    )

    # Check occupancy status
    same_occupancy = (
        df["occupied"] == df["occupied"].shift(1)
    )

    # Detect sudden increases
    df["spike"] = (
        consecutive
        & same_occupancy
        & (df["energy_change"] >= 2.0)
        & (
            (df["percentage_change"] >= 100)
            | (df["previous_usage"] == 0)
        )
    )

    # Detect abnormal spikes
    df["abnormal_spike"] = (
        df["spike"]
        & df["anomaly"]
    )

    # Detect normal peak increases
    df["normal_peak"] = (
        df["spike"]
        & ~df["anomaly"]
        & df["baseline"].notna()
    )

    # Round numerical results
    df["percentage_change"] = df["percentage_change"].round(2)
    df["energy_change"] = df["energy_change"].round(2)

    return df