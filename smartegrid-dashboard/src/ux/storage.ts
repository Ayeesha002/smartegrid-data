import { useEffect, useState } from "react";

// Browser storage stands in for the database until the /api/v1 endpoints exist.
// Swap the read/write below for fetch calls and the screens stay the same.
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try { const s = localStorage.getItem(`smartegrid.${key}`); return s ? (JSON.parse(s) as T) : initial; }
    catch { return initial; }
  });
  useEffect(() => {
    try { localStorage.setItem(`smartegrid.${key}`, JSON.stringify(value)); } catch { /* storage unavailable */ }
  }, [key, value]);
  return [value, setValue] as const;
}
