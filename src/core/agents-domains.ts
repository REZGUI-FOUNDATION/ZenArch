// The shared agents repo, domains side (P5-064, design docs/design/P5-062-one-cockpit.md): turns DOMAINS.md
// into rows. Pure: no file, no network, no clock. A row that does not parse is skipped; nothing throws.
import { cell, MAX_ROWS, MAX_TEXT, table } from "./agents-registry.ts";

/** `executors` is the list of names, or `"all"` when the cell says `all`. */
export interface DomainRow {
  domain: string; scope?: string | undefined; owner?: string | undefined; executors: string[] | "all";
  reportsTo?: string | undefined; notes?: string | undefined;
}

export function parseExecutors(s: string | undefined): string[] | "all" {
  const list = (s ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "");
  return list.length === 1 && list[0]!.toLowerCase() === "all" ? "all" : list;
}

/** Table `Domain | Scope | Owner | Executors | Reports to | Notes`. Columns are matched by name, in any order; others are ignored. */
export function parseDomains(md: string | undefined): DomainRow[] {
  const t = table(md === undefined || md.length > MAX_TEXT ? [] : md.split(/\r?\n/), "domain");
  if (!t) return [];
  const out: DomainRow[] = [];
  for (const r of t.rows) {
    const get = (n: string) => (t.head.indexOf(n) < 0 ? undefined : cell(r[t.head.indexOf(n)]));
    const domain = get("domain");
    if (!domain || out.length >= MAX_ROWS) continue;
    const row: DomainRow = { domain, executors: parseExecutors(get("executors")) };
    for (const [k, h] of [["scope", "scope"], ["owner", "owner"], ["reportsTo", "reports to"], ["notes", "notes"]] as const) {
      const v = get(h);
      if (v) row[k] = v;
    }
    out.push(row);
  }
  return out;
}
