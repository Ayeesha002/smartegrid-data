import pandas as pd
import numpy as np


def detect_anomalies(df):

    df = df.copy()

    # Convert timestamps into datetime format
    df["timestamp"] = pd.to_datetime(df["timestamp"])

    # Arrange readings chronologically
    df = df.sort_values("timestamp").reset_index(drop=True)

    # Extract the hour of consumption
    df["hour"] = df["timestamp"].dt.hour

    # Create result columns
    df["baseline"] = np.nan
    df["threshold"] = np.nan
    df["anomaly"] = False

    # Group similar consumption periods
    groups = df.groupby(["hour", "occupied"])

    for _, group in groups:

        history = []

        for index, row in group.iterrows():

            current_usage = row["energy_kwh"]

            # Require at least 3 previous readings
            if len(history) >= 3:

                previous = history[-14:]

                median = np.median(previous)

                mad = np.median(
                    np.abs(np.array(previous) - median)
                )

                # Calculate adaptive threshold
                threshold = median + max(
                    3 * mad,
                    0.5 * median,
                    0.5
                )

                df.at[index, "baseline"] = round(median, 2)
                df.at[index, "threshold"] = round(threshold, 2)

                # Detect unusually high consumption
                if current_usage > threshold:
                    df.at[index, "anomaly"] = True

            # Add current reading to historical data
            history.append(current_usage)

    return df