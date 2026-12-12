import pandas as pd


def detect_peak_hours(df):

    df = df.copy()

    # Convert timestamps
    df["timestamp"] = pd.to_datetime(df["timestamp"])

    # Extract hour
    df["hour"] = df["timestamp"].dt.hour

    # Select normal occupied readings
    valid_data = df[
        (df["occupied"] == True)
        & (~df["anomaly"])
    ]

    # Calculate hourly consumption statistics
    hourly_profile = (
        valid_data.groupby("hour")["energy_kwh"]
        .agg(["mean", "median", "count"])
        .reset_index()
    )

    # Rename columns
    hourly_profile.columns = [
        "hour",
        "average_kwh",
        "median_kwh",
        "observations"
    ]

    # Require sufficient historical data
    hourly_profile = hourly_profile[
        hourly_profile["observations"] >= 3
    ].copy()

    # Calculate dynamic thresholds
    peak_threshold = hourly_profile["median_kwh"].quantile(0.70)

    low_threshold = hourly_profile["median_kwh"].quantile(0.30)

    # Default classification
    hourly_profile["classification"] = "NORMAL"

    # Avoid classifying a flat profile as peak or low
    if peak_threshold > low_threshold:

        hourly_profile.loc[
            hourly_profile["median_kwh"] >= peak_threshold,
            "classification"
        ] = "PEAK"

        hourly_profile.loc[
            hourly_profile["median_kwh"] <= low_threshold,
            "classification"
        ] = "LOW"

    # Round numerical results
    hourly_profile["average_kwh"] = (
        hourly_profile["average_kwh"].round(2)
    )

    hourly_profile["median_kwh"] = (
        hourly_profile["median_kwh"].round(2)
    )

    return hourly_profile