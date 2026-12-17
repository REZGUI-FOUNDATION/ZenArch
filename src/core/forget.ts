// "Forget this session" (task P4-049, design docs/design/P4-007-backup-forget.md).
// Removes one session's data from the data home: its journal lines (each day file is rewritten to a
// temp file, then renamed), its chat and uploads, its decision files and its status-line file; the index
// is dropped so it rebuilds from the journal without the session. The audit log is never rewritten (its
// hash chain must stay valid; entries name sessions and actions, never content); the forget itself is
// audited with counts only. Started only by the human (CLI with --yes, or a confirmed write route).
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { AuditLog } from "./audit.ts";
import { isValidSessionId } from "./chat.ts";
import { splitLines } from "./journal.ts";
import { resolveInside } from "./paths.ts";
import { replaceFile } from "../sensors/replace-file.mjs";

export interface ForgetResult { journalLines: number; files: number }

const sessionOf = (data: unknown): unknown => {
  if (typeof data !== "object" || data === null) return undefined;
  const d = data as Record<string, unknown>;
  return d["session_id"] ?? d["session"];
};

function lineIsSession(text: string, id: string): boolean {
  try {
    return sessionOf((JSON.parse(text) as { data?: unknown }).data) === id;
  } catch {
    return false;
  }
}

function forgetJournal(home: string, id: string): number {
  const dir = resolveInside(home, "events");
  if (!existsSync(dir)) return 0;
  let removed = 0;
  for (const name of readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n))) {
    const file = resolveInside(home, `events/${name}`);
    const { lines, torn } = splitLines(readFileSync(file, "utf8"));
    const keep = lines.filter((l, i) => (torn && i === lines.length - 1) || !lineIsSession(l, id));
    if (keep.length === lines.length) continue;
    removed += lines.length - keep.length;
    const temp = `${file}.forget.tmp`;
    writeFileSync(temp, keep.map((l) => `${l}\n`).join(""), { mode: 0o600 });
    replaceFile(temp, file);
  }
  return removed;
}

function removeIfSession(home: string, sub: string, id: string): number {
  const dir = resolveInside(home, sub);
  if (!existsSync(dir)) return 0;
  let n = 0;
  for (const name of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const file = resolveInside(home, `${sub}/${name}`);
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      // silent: a file that is not JSON is not a session file of this id
      continue;
    }
    if (sessionOf(json) !== id) continue;
    rmSync(file, { force: true });
    n += 1;
  }
  return n;
}

/** Forget every trace of one session in the data home except the audit log. */
export function forgetSession(home: string, id: string, now: Date = new Date()): ForgetResult {
  if (!isValidSessionId(id)) throw new Error("invalid session id");
  const journalLines = forgetJournal(home, id);
  let files = 0;
  for (const sub of [`chat/${id}`, `chat-uploads/${id}`]) {
    const dir = resolveInside(home, sub);
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
      files += 1;
    }
  }
  const line = resolveInside(home, `sensors/lines/${id}.json`);
  if (existsSync(line)) {
    rmSync(line, { force: true });
    files += 1;
  }
  files += removeIfSession(home, "decisions/pending", id) + removeIfSession(home, "decisions/answers", id);
  for (const name of readdirSync(path.resolve(home)).filter((n) => /^index\.db/.test(n))) rmSync(resolveInside(home, name), { force: true });
  new AuditLog(home).append({ actor: "human", action: "forget.session", target: id, detail: { journalLines, files } }, { at: now });
  return { journalLines, files };
}
