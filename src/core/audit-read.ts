// Read audit entries inside a time window, oldest first (P2-064, P2-081). Read only: the chain is checked by
// AuditLog.verify(), not here. A line that does not parse is skipped. Only the day files the window touches are read.
import { readFileSync } from "node:fs";
import type { AuditEntry } from "./audit.ts";
import { auditFiles } from "./audit-files.ts";
import { splitLines } from "./journal.ts";
import { resolveInside } from "./paths.ts";

export function auditBetween(home: string, from: Date, to: Date): AuditEntry[] {
  const first = from.toISOString().slice(0, 10);
  const last = to.toISOString().slice(0, 10);
  const out: AuditEntry[] = [];
  for (const { name, day, segment } of auditFiles(home)) {
    // A segment after a clock that went back holds entries older than its name.
    if (day < first || (day > last && segment === 0)) continue;
    for (const text of splitLines(readFileSync(resolveInside(home, `audit/${name}`), "utf8")).lines) {
      let entry: AuditEntry;
      try {
        entry = JSON.parse(text) as AuditEntry;
      } catch {
        // silent: a damaged audit line is skipped here; `zenarch audit` and the audit check name it
        continue;
      }
      const t = Date.parse(entry.ts);
      if (t >= from.getTime() && t <= to.getTime()) out.push(entry);
    }
  }
  return out;
}
