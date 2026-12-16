// The emergency stop (P2-051, board decision docs/design/P2-decisions.md section 2). One document,
// <home>/control/halt.json, that the hooks read with no server: while it says halted, the policy engine denies
// every new action in both modes, and halting also denies every pending request. It never closes a session
// and never kills an agent tool (rule 9): a command that already started goes on. Anyone may halt (it only
// makes things safer); only the human resumes, and after a resume godmode stays off until the human turns it
// on again. Both are audited (`halt.on`, `halt.off`, `halt.refused`).
import { existsSync } from "node:fs";

import { AuditLog } from "./audit.ts";
import { resolveInside } from "./paths.ts";
import { DamagedDocument, readDoc, type Source, writeDoc } from "./control.ts";
import { listPending, writeAnswer } from "./decisions.ts";
import { readPolicy, savePolicy } from "./policy-store.ts";
import { HALT_MESSAGE, parseHalt } from "../sensors/policy-settings.mjs";

export const HALT_DOC = "halt";

/** `damaged`: the file is there but cannot be read, so it counts as stopped. */
export interface HaltState { halted: boolean; since?: string; by?: string; damaged?: true }

/** Thrown when a resume does not come from the human. */
export class ResumeRefused extends Error {
  override name = "ResumeRefused";
}

const who = (s: Source) => `${s.kind}${s.id ? `:${s.id}` : ""}`;

/** The stop state; not halted when the file is missing. A damaged file reads as halted: it fails safe. */
export function readHalt(home: string): HaltState {
  if (!existsSync(resolveInside(home, `control/${HALT_DOC}.json`))) return { halted: false };
  try {
    return parseHalt(readDoc(home, HALT_DOC)) ?? { halted: true, damaged: true };
  } catch (e) {
    if (e instanceof DamagedDocument) return { halted: true, damaged: true };
    throw e;
  }
}

/** Stop: deny every pending request and every new action until resume. Returns how many pending were denied. */
export function halt(home: string, source: Source, now: Date = new Date()): { denied: number; already: boolean } {
  const before = readHalt(home);
  if (!before.halted) {
    const doc = { v: 1, halted: true, since: now.toISOString(), by: who(source) };
    writeDoc(home, HALT_DOC, doc);
  }
  let denied = 0;
  for (const p of listPending(home, now)) if (writeAnswer(home, p.id, "deny", HALT_MESSAGE, now) === "ok") denied++;
  new AuditLog(home).append({ actor: who(source), action: "halt.on", detail: { denied, already: before.halted } }, { at: now });
  return { denied, already: before.halted };
}

/** Resume (human only). godmode stays off until the human turns it on again. */
export function resume(home: string, source: Source, now: Date = new Date()): HaltState {
  const audit = new AuditLog(home);
  if (source.kind !== "human") {
    audit.append({ actor: who(source), action: "halt.refused", detail: { reason: "only the human resumes" } }, { at: now });
    throw new ResumeRefused(`only the human resumes, not ${source.kind}`);
  }
  const doc = { v: 1, halted: false, since: now.toISOString(), by: who(source) };
  const { godmode } = readPolicy(home); // a damaged policy throws here, before anything resumes
  writeDoc(home, HALT_DOC, doc);
  if (godmode) savePolicy(home, source, { godmode: false }, now);
  audit.append({ actor: who(source), action: "halt.off" }, { at: now });
  return { halted: false, since: doc.since, by: doc.by };
}
