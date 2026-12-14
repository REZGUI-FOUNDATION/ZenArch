// The adapter catalog (P1-052): the tools ZenArch has an adapter for, or plans one for. Product names live
// here, in data, and nowhere in UI code (AGENTS.md rule 8). The data is src/adapters/catalog.json.
// `source` is the value rows carry as `tool` when the tool is connected: "session" for the interactive
// agent session adapter, "agents:<source>" for an orchestrator. A planned tool has no rows yet, so its
// `source` is its own `id` until its adapter defines one.
import { readFileSync } from "node:fs";

export interface CatalogEntry {
  id: string;
  name: string;
  role: string;
  source: string;
  status: "adapter" | "planned";
  phase: number;
  url: string;
}

export function validateCatalog(value: unknown): CatalogEntry[] {
  if (!Array.isArray(value)) throw new Error("catalog: not a list");
  const ids = new Set<string>();
  return value.map((raw, i) => {
    const e = raw as Record<string, unknown>;
    for (const k of ["id", "name", "role", "source", "url"]) {
      if (typeof e[k] !== "string" || e[k] === "") throw new Error(`catalog[${i}]: ${k} must be a non-empty string`);
    }
    if (e["status"] !== "adapter" && e["status"] !== "planned") throw new Error(`catalog[${i}]: status must be adapter or planned`);
    if (typeof e["phase"] !== "number" || !Number.isInteger(e["phase"]) || e["phase"] < 1) throw new Error(`catalog[${i}]: phase must be a whole number from 1`);
    if (!/^https:\/\//.test(e["url"] as string)) throw new Error(`catalog[${i}]: url must be https`);
    if (ids.has(e["id"] as string)) throw new Error(`catalog[${i}]: duplicate id ${e["id"] as string}`);
    ids.add(e["id"] as string);
    return e as unknown as CatalogEntry;
  });
}

export function loadCatalog(): CatalogEntry[] {
  return validateCatalog(JSON.parse(readFileSync(new URL("./catalog.json", import.meta.url), "utf8")));
}
