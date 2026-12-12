import Papa from "papaparse";
// Fetch a CSV from /public/data and parse it into typed rows.
export async function loadCsv<T>(file: string): Promise<T[]> {
  const text = await (await fetch(`/data/${file}`)).text();
  const out = Papa.parse<T>(text, { header: true, dynamicTyping: true, skipEmptyLines: true });
  return out.data;
}
