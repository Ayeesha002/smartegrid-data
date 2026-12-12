import pandas as pd


def detect_wastage(df):

    df = df.copy()

    df["timestamp"] = pd.to_datetime(df["timestamp"])

    df = df.sort_values("timestamp").reset_index(drop=True)

    # Identify abnormal consumption during unoccupied hours
    suspicious = (
        (df["occupied"] == False)
        & df["anomaly"]
        & df["baseline"].notna()
    )

    # Check if readings are consecutive
    consecutive = (
        df["timestamp"].diff() == pd.Timedelta(hours=1)
    )

    # Identify the beginning of each new event
    new_event = (
        ~suspicious
        | ~consecutive
        | ~suspicious.shift(1, fill_value=False)
    )

    # Assign event groups
    event_group = new_event.cumsum()

    # Calculate duration of suspicious consumption
    duration = suspicious.groupby(event_group).transform("sum")

    # Confirm sustained potential wastage
    df["wastage"] = (
        suspicious
        & (duration >= 2)
    )

    # Assign IDs to wastage events
    df["wastage_event"] = event_group.where(
        df["wastage"]
    ).astype("Int64")

    # Calculate potential wasted energy
    df["wasted_kwh"] = 0.0

    df.loc[df["wastage"], "wasted_kwh"] = (
        df.loc[df["wastage"], "energy_kwh"]
        - df.loc[df["wastage"], "baseline"]
    ).clip(lower=0).round(2)

    return df
    