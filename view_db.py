import sqlite3
import tkinter as tk
from tkinter import ttk
import pandas as pd
import matplotlib.pyplot as plt

conn = sqlite3.connect("smartegrid.db")
meters_df = pd.read_sql("SELECT * FROM meters", conn)
readings_df = pd.read_sql("SELECT * FROM energy_readings", conn)
conn.close()

root = tk.Tk()
root.title("SmartEGrid Database Viewer (smartegrid.db)")
root.geometry("760x480")

tk.Label(root, text="Meters Table", font=("Segoe UI", 11, "bold")).pack(pady=(8, 2))
t1 = ttk.Treeview(root, columns=list(meters_df.columns), show="headings", height=3)
for col in meters_df.columns:
    t1.heading(col, text=col)
    t1.column(col, width=180, anchor="center")
for _, row in meters_df.iterrows():
    t1.insert("", "end", values=list(row))
t1.pack(fill="x", padx=12)

tk.Label(root, text="Energy Readings Table (336 Rows — Valid & Flagged)", font=("Segoe UI", 11, "bold")).pack(pady=(12, 2))
frame = tk.Frame(root)
frame.pack(fill="both", expand=True, padx=12, pady=(0, 12))

t2 = ttk.Treeview(frame, columns=list(readings_df.columns), show="headings")
scroll = ttk.Scrollbar(frame, orient="vertical", command=t2.yview)
t2.configure(yscrollcommand=scroll.set)

for col in readings_df.columns:
    t2.heading(col, text=col)
    t2.column(col, width=130, anchor="center")
for _, row in readings_df.iterrows():
    t2.insert("", "end", values=list(row))

t2.pack(side="left", fill="both", expand=True)
scroll.pack(side="right", fill="y")

valid = readings_df[readings_df["is_valid"] == 1].copy()
valid["timestamp"] = pd.to_datetime(valid["timestamp"])

plt.figure(figsize=(10, 4.5))
for mid, name in [(1, "Home-Meter-1"), (2, "Office-Meter-1")]:
    sub = valid[valid["meter_id"] == mid]
    plt.plot(sub["timestamp"], sub["kwh"], label=name)

plt.title("SmartEGrid — 7-Day Hourly Consumption (With 2 Injected Spikes)")
plt.xlabel("Timestamp")
plt.ylabel("Consumption (kWh)")
plt.legend()
plt.grid(True, alpha=0.3)
plt.tight_layout()
plt.show(block=False)

root.mainloop()