// Audit the secrets written to files (task P4-060): each `secret.written` journal line of the observer
// hook (src/sensors/written-secrets.mjs) becomes exactly one audit entry, with the file name and the
// kinds, never the secret or the full path. The sensor cannot write the hash-chained audit itself, so
// the server does it once a minute. The ids already audited are kept in the control state
// (`secrets-audited`, the last 1000), so a restart never audits a line twice.
import { statSync } from "node:fs";
import path from "node:path";

import { readNew, type Cursor } from "../adapters/claude-code/cursor.ts";
import { DamagedDocument, readDoc, writeDoc } from "./control.ts";
import { utcDay } from "./journal.ts";
import { resolveInside } from "./paths.ts";

export const AUDITED_DOC = "secrets-audited";
const KEEP = 1000;
const TICK_MS = 60_000;
/** As the sensor and the journal write it (JSON.stringify). Only these lines are parsed. */
const MARK = '"type":"secret.written"';

/** How far each day file was read. A busy day holds tens of megabytes, so a round reads only what is new. */
export type Places = Map<string, { cursor: Cursor; ino: number }>;

export type AuditFn = (entry: { action: string; target?: string; detail?: unknown }) => void;

function audited(home: string): string[] {
  const raw = readDoc(home, AUDITED_DOC) as { v?: unknown; ids?: unknown } | undefined;
  return raw?.v === 1 && Array.isArray(raw.ids) ? raw.ids.filter((x): x is string => typeof x === "string") : [];
}

/** The new secret.written records of one day, and the place to go on from. Damaged lines are skipped. */
function newLines(home: string, day: string, places: Places): { records: { id: string; data: unknown }[]; place?: { cursor: Cursor; ino: number } } {
  const file = resolveInside(home, `events/${day}.jsonl`);
  let ino: number;
  try {
    ino = statSync(file).ino;
  } catch {
    return { records: [] }; // no file for that day yet
  }
  const before = places.get(day);
  const got = readNew(file, before?.ino === ino ? before.cursor : undefined); // a replaced file is read from its top
  const records: { id: string; data: unknown }[] = [];
  for (const line of got.lines) {
    if (!line.text.includes(MARK)) continue;
    try {
      const r = JSON.parse(line.text) as { id?: unknown; type?: unknown; data?: unknown };
      if (r.type === "secret.written" && typeof r.id === "string") records.push({ id: r.id, data: r.data });
    } catch {
      // silent: a damaged line, as in the journal reader
    }
  }
  return { records, place: { cursor: got.cursor, ino } };
}

/** Audit the secret.written lines of today and yesterday (UTC) not audited yet. Returns how many. */
export function auditSecretsWritten(home: string, now: Date, audit: AuditFn, places: Places = new Map()): number {
  const days = [utcDay(new Date(now.getTime() - 86_400_000)), utcDay(now)];
  const done = audited(home);
  const seen = new Set(done);
  let count = 0;
  const next: Places = new Map();
  try {
    for (const day of days) {
      const { records, place } = newLines(home, day, places);
      if (place !== undefined) next.set(day, place);
      for (const r of records) {
        if (seen.has(r.id)) continue;
        const d = (typeof r.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
        const file = typeof d["file_path"] === "string" ? path.basename(d["file_path"].replace(/\\/g, "/")) : "unknown";
        const kinds = Array.isArray(d["kinds"]) ? d["kinds"].filter((k) => typeof k === "string") : [];
        audit({ action: "secret.written", target: file, detail: { kinds, session: typeof d["session_id"] === "string" ? d["session_id"] : undefined, record: r.id } });
        seen.add(r.id);
        done.push(r.id);
        count += 1;
      }
    }
  } finally {
    // Also when an audit failed part way: the ids audited before it are saved, so the next round skips them (#790).
    if (count > 0) {
      const doc: { v: number; ids: string[] } = { v: 1, ids: done.slice(-KEEP) };
      writeDoc(home, AUDITED_DOC, doc);
    }
  }
  // Only now: a round that failed reads the same lines again.
  places.clear();
  for (const [day, place] of next) places.set(day, place);
  return count;
}

/** Run auditSecretsWritten now and once a minute. A failure never stops the server. */
export function startSecretsAudit(home: string, audit: AuditFn, everyMs: number = TICK_MS): { stop(): void } {
  let told = false;
  const places: Places = new Map();
  const run = (): void => {
    try {
      auditSecretsWritten(home, new Date(), audit, places);
      told = false;
    } catch (e) {
      // The next tick tries again. A damaged record stops this audit, so the audit log says it once.
      if (!(e instanceof DamagedDocument) || told) return;
      told = true;
      try {
        audit({ action: "secrets.audit-stopped", target: AUDITED_DOC, detail: { reason: e.message } });
      } catch {
        // silent: the audit log itself cannot be written
      }
    }
  };
  run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
