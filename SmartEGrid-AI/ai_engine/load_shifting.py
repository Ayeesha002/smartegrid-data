import pandas as pd


def recommend_load_shifting(hourly_profile, flexible_load=1.0):

    profile = hourly_profile.copy()

    if flexible_load <= 0:
        raise ValueError("Flexible load must be positive")

    # Identify peak hours
    peak_hours = profile[
        profile["classification"] == "PEAK"
    ]

    # Identify low consumption hours
    low_hours = profile[
        profile["classification"] == "LOW"
    ]

    if peak_hours.empty or low_hours.empty:
        return None

    # Calculate original peak consumption
    original_peak = profile["median_kwh"].max()

    best_option = None
    best_reduction = 0

    # Evaluate possible load transfers
    for peak_index, peak in peak_hours.iterrows():

        for low_index, low in low_hours.iterrows():

            # Prevent shifting more than available
            if peak["median_kwh"] < flexible_load:
                continue

            # Create a simulated consumption profile
            simulated = profile.copy()

            # Remove flexible load from peak hour
            simulated.at[peak_index, "median_kwh"] -= flexible_load

            # Add flexible load to low consumption hour
            simulated.at[low_index, "median_kwh"] += flexible_load

            # Calculate new overall peak
            new_peak = simulated["median_kwh"].max()

            # Calculate peak reduction
            reduction = original_peak - new_peak

            # Select the best improvement
            if reduction > best_reduction:

                best_reduction = reduction

                reduction_percentage = (
                    reduction / original_peak
                ) * 100

                best_option = {
                    "from_hour": int(peak["hour"]),
                    "to_hour": int(low["hour"]),
                    "shifted_kwh": float(flexible_load),
                    "original_peak": round(float(original_peak), 2),
                    "new_peak": round(float(new_peak), 2),
                    "peak_reduction": round(float(reduction), 2),
                    "reduction_percentage": round(
                        float(reduction_percentage), 2
                    ),
                    "recommendation": (
                        f"Consider shifting {flexible_load} kWh "
                        f"of flexible consumption from "
                        f"{int(peak['hour']):02d}:00 to "
                        f"{int(low['hour']):02d}:00."
                    )
                }

    return best_option