import { loadCsv } from "../data/loadCsv";
import type { Reading } from "../types";

// Stands in for GET /api/v1/readings. Invalid rows are excluded (handoff contract 2).
let cache: Promise<Reading[]> | undefined;
export const loadHistory = () =>
  (cache ??= loadCsv<Reading & { is_valid?: boolean }>("energy_readings_7d.csv").then(rows => rows.filter(r => r.is_valid !== false)));
