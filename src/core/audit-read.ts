// Read audit entries inside a time window, oldest first (P2-064, P2-081). Read only: the chain is checked by
// AuditLog.verify(), not here. A line that does not parse is skipped. Only the day files the window touches are read.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { AuditEntry } from "./audit.ts";
import { splitLines } from "./journal.ts";
import { resolveInside } from "./paths.ts";

export function auditBetween(home: string, from: Date, to: Date): AuditEntry[] {
  const dir = resolveInside(home, "audit");
  if (!existsSync(dir)) return [];
  const first = from.toISOString().slice(0, 10);
  const last = to.toISOString().slice(0, 10);
  const out: AuditEntry[] = [];
  for (const name of readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort()) {
    const day = name.slice(0, 10);
    if (day < first || day > last) continue;
    for (const text of splitLines(readFileSync(resolveInside(home, `audit/${name}`), "utf8")).lines) {
      let entry: AuditEntry;
      try {
        entry = JSON.parse(text) as AuditEntry;
      } catch {
        continue;
      }
      const t = Date.parse(entry.ts);
      if (t >= from.getTime() && t <= to.getTime()) out.push(entry);
    }
  }
  return out;
}
