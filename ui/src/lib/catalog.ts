// The adapter catalog on the network map (P1-052). Pure. GET /api/catalog lists the tools ZenArch has an
// adapter for or plans one for; the ones with no connected rows are drawn faint. Product names come from
// this data only (AGENTS.md rule 8): UI code never names a product. The shape mirrors src/adapters/catalog.ts.
import { asLevel } from "./adapter-levels.ts";
import type { Level } from "./adapter-levels.ts";
import type { Row } from "./rows.ts";

export interface CatalogEntry { id: string; name: string; role: string; source: string; status: "adapter" | "planned"; phase: number; url: string; /** The certification level of its adapter (P6-154), when it ships one. */ level?: Level }

export function parseCatalog(v: unknown): CatalogEntry[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: CatalogEntry[] = [];
  for (const raw of v) {
    const e = raw as Record<string, unknown> | null;
    if (!e || typeof e !== "object") return undefined;
    const { id, name, role, source, status, phase, url } = e;
    if (typeof id !== "string" || typeof name !== "string" || typeof role !== "string" || typeof source !== "string" || typeof url !== "string") return undefined;
    if ((status !== "adapter" && status !== "planned") || typeof phase !== "number") return undefined;
    if (!/^https:\/\//.test(url)) return undefined; // a link opens only an https page
    const level = asLevel(e["level"]);
    out.push({ id, name, role, source, status, phase, url, ...(level === undefined ? {} : { level }) });
  }
  return out;
}

/** The catalog tools with no connected rows, in catalog order. */
export function notConnected(catalog: readonly CatalogEntry[], rows: readonly Row[]): CatalogEntry[] {
  const live = new Set(rows.map((r) => r.tool));
  return catalog.filter((e) => !live.has(e.source));
}
