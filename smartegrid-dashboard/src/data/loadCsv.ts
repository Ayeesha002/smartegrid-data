import Papa from "papaparse";
// Fetch a CSV from /public/data and parse it into typed rows.
export async function loadCsv<T>(file: string): Promise<T[]> {
  const response = await fetch(`/data/${file}`);
  if (!response.ok) throw new Error(`Could not load ${file} (${response.status})`);
  const text = await response.text();
  const out = Papa.parse<T>(text, { header: true, dynamicTyping: true, skipEmptyLines: true });
  if (out.errors.length) throw new Error(`Could not parse ${file}`);
  return out.data;
}
