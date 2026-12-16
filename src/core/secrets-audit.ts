// Audit the secrets written to files (task P4-060): each `secret.written` journal line of the observer
// hook (src/sensors/written-secrets.mjs) becomes exactly one audit entry, with the file name and the
// kinds, never the secret or the full path. The sensor cannot write the hash-chained audit itself, so
// the server does it once a minute. The ids already audited are kept in the control state
// (`secrets-audited`, the last 1000), so a restart never audits a line twice.
import path from "node:path";

import { DamagedDocument, readDoc, writeDoc } from "./control.ts";
import { Journal, utcDay } from "./journal.ts";

export const AUDITED_DOC = "secrets-audited";
const KEEP = 1000;
const TICK_MS = 60_000;

export type AuditFn = (entry: { action: string; target?: string; detail?: unknown }) => void;

function audited(home: string): string[] {
  const raw = readDoc(home, AUDITED_DOC) as { v?: unknown; ids?: unknown } | undefined;
  return raw?.v === 1 && Array.isArray(raw.ids) ? raw.ids.filter((x): x is string => typeof x === "string") : [];
}

/** Audit the secret.written lines of today and yesterday (UTC) not audited yet. Returns how many. */
export function auditSecretsWritten(home: string, now: Date, audit: AuditFn): number {
  const journal = new Journal(home);
  const days = [utcDay(new Date(now.getTime() - 86_400_000)), utcDay(now)];
  const done = audited(home);
  const seen = new Set(done);
  let count = 0;
  for (const day of days) {
    for (const r of journal.read(day).records) {
      if (r.type !== "secret.written" || seen.has(r.id)) continue;
      const d = (typeof r.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
      const file = typeof d["file_path"] === "string" ? path.basename(d["file_path"].replace(/\\/g, "/")) : "unknown";
      const kinds = Array.isArray(d["kinds"]) ? d["kinds"].filter((k) => typeof k === "string") : [];
      audit({ action: "secret.written", target: file, detail: { kinds, session: typeof d["session_id"] === "string" ? d["session_id"] : undefined, record: r.id } });
      seen.add(r.id);
      done.push(r.id);
      count += 1;
    }
  }
  if (count > 0) {
    const doc: { v: number; ids: string[] } = { v: 1, ids: done.slice(-KEEP) };
    writeDoc(home, AUDITED_DOC, doc);
  }
  return count;
}

/** Run auditSecretsWritten now and once a minute. A failure never stops the server. */
export function startSecretsAudit(home: string, audit: AuditFn, everyMs: number = TICK_MS): { stop(): void } {
  let told = false;
  const run = (): void => {
    try {
      auditSecretsWritten(home, new Date(), audit);
      told = false;
    } catch (e) {
      // The next tick tries again. A damaged record stops this audit, so the audit log says it once.
      if (!(e instanceof DamagedDocument) || told) return;
      told = true;
      try {
        audit({ action: "secrets.audit-stopped", target: AUDITED_DOC, detail: { reason: e.message } });
      } catch {
        // the audit log itself cannot be written
      }
    }
  };
  run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
