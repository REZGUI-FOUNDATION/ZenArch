// GET /api/audit (part 1.9, #68): the Security & audit viewer reads the newest audit entries
// and the result of the hash-chain check. Read only; nothing is written or repaired here.
import { readFileSync } from "node:fs";
import { AuditLog } from "../core/audit.ts";
import type { AuditEntry, VerifyResult } from "../core/audit.ts";
import { auditFiles } from "../core/audit-files.ts";
import { splitLines } from "../core/journal.ts";
import { resolveInside } from "../core/paths.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";

export interface AuditView {
  verify: VerifyResult;
  /** Newest first, at most `limit`. Lines that do not parse are skipped (the check reports them). */
  entries: AuditEntry[];
}

export function auditView(home: string, limit = 50): AuditView {
  const verify = new AuditLog(home).verify();
  const entries: AuditEntry[] = [];
  for (const { name } of auditFiles(home).reverse()) {
    const { lines } = splitLines(readFileSync(resolveInside(home, `audit/${name}`), "utf8"));
    for (const text of lines.reverse()) {
      if (entries.length >= limit) return { verify, entries };
      try {
        entries.push(JSON.parse(text) as AuditEntry);
      } catch {
        // silent: a bad line: verify() names it
      }
    }
  }
  return { verify, entries };
}

export function auditRoute(home: string): Route {
  return (_req, res, url) => {
    if (url.pathname !== "/api/audit") return false;
    send(res, 200, "application/json; charset=utf-8", JSON.stringify(auditView(home)));
    return true;
  };
}
