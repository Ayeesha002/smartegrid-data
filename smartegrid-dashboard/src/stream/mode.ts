export type DataSourceMode = "csv" | "backend";

export function dataSourceMode(value: string | undefined): DataSourceMode {
  return value === "backend" || value === "ws" ? "backend" : "csv";
}
