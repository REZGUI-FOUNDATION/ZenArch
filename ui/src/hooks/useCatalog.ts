// The adapter catalog from GET /api/catalog, read once. It never changes while ZenArch runs.
import { useEffect, useState } from "react";
import { parseCatalog } from "../lib/catalog.ts";
import type { CatalogEntry } from "../lib/catalog.ts";

export function useCatalog(): CatalogEntry[] {
  const [items, setItems] = useState<CatalogEntry[]>([]);
  useEffect(() => {
    let alive = true;
    fetch("/api/catalog", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((v: unknown) => alive && setItems(parseCatalog(v) ?? []), () => undefined);
    return () => { alive = false; };
  }, []);
  return items;
}
