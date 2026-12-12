import pandas as pd
import json

from ai_engine.engine import analyze_energy


# Load simulated dataset
df = pd.read_csv("data/energy_data.csv")

# Run the complete AI engine
analysis = analyze_energy(
    df,
    flexible_load=1.0
)

# Display summary
print("\nSMART ENERGY AI ENGINE")
print("=" * 50)

print(
    json.dumps(
        analysis["summary"],
        indent=4
    )
)

# Display optimization
print("\nLOAD SHIFTING")
print("=" * 50)

print(
    json.dumps(
        analysis["load_shifting"],
        indent=4
    )
)

# Save the complete AI response
with open(
    "data/complete_analysis.json",
    "w",
    encoding="utf-8"
) as file:

    json.dump(
        analysis,
        file,
        indent=4,
        allow_nan=False
    )

print("\nComplete AI analysis saved successfully!")