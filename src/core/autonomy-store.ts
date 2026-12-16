// Autonomy rules in the control state (task P4-034, design docs/design/P4-005-autonomy.md).
// One document, <home>/control/autonomy.json, never touched by an index rebuild. The system never grants
// itself a permission: a change is accepted only from the human source; a change asked by an agent, an
// automation or a device is refused, audited (`autonomy.refused`) and nothing is written. Every accepted
// change is audited (`autonomy.change`) with the rules before and after, as plain text.
import { homedir } from "node:os";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { ACTION_KINDS, type AutonomyRule, describeRule } from "./autonomy.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import { folderProblem } from "../sensors/trusted-folders.mjs";

export const AUTONOMY_DOC = "autonomy";
const NAME = z.string().min(1).max(200);
/** A folder path (read by the hooks for real sessions) or the plain name of a task's project (read by requestAction). */
const TRUSTED = z.string().min(1).max(1000);
const Rule = z.object({ agent: NAME.optional(), project: NAME.optional(), kind: z.enum(ACTION_KINDS), decision: z.enum(["allow", "ask", "deny"]) }).strict();
const Doc = z.object({ v: z.literal(1), rules: z.array(Rule).max(500), trustedProjects: z.array(TRUSTED).max(200).optional() });
type DocValue = z.infer<typeof Doc>;

/** Thrown when a change does not come from the human. */
export class AutonomyRefused extends Error {
  override name = "AutonomyRefused";
}

function readDocValue(home: string): DocValue {
  const raw = readDoc(home, AUTONOMY_DOC);
  if (raw === undefined) return { v: 1, rules: [] };
  return parseAutonomy(raw);
}

/** The document in its full shape; throws when it is not one. Pure; a repair checks a copy with it (P6-098). */
export function parseAutonomy(raw: unknown): DocValue {
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error(`the autonomy rules are damaged: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return parsed.data;
}

/** The saved rules; none when the file is missing. A damaged file throws: no rule is guessed. */
export function readAutonomy(home: string): AutonomyRule[] {
  return readDocValue(home).rules as AutonomyRule[];
}

/** The projects the human marked as trusted (P4-036, P4-062): folder paths, or plain names of task projects. */
export function readTrustedProjects(home: string): string[] {
  return readDocValue(home).trustedProjects ?? [];
}

// Refuse and audit a change that does not come from the human. Returns the actor text.
function human(audit: AuditLog, source: Source, now: Date): string {
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "autonomy.refused", detail: { reason: "only the human changes autonomy" } }, { at: now });
    throw new AutonomyRefused(`autonomy can only be changed by the human, not by ${source.kind}`);
  }
  return who;
}

/** A plain project name: no separator, and not `.`, `..`, `~` or a drive such as `D:`. */
const isProjectName = (entry: string): boolean => !/[\\/]/.test(entry) && !/^(\.{1,2}|~|[a-z]:)$/i.test(entry);

/**
 * Replace the trusted project list. Same rule as the rules: only the human, every change audited. A new entry
 * that is not a plain name must be a folder that can be trusted: never a drive, the home folder or a relative path.
 */
export function saveTrustedProjects(home: string, source: Source, projects: unknown, now: Date = new Date(), userHome: string = homedir()): string[] {
  const audit = new AuditLog(home);
  const who = human(audit, source, now);
  const parsed = z.array(TRUSTED).max(200).safeParse(projects);
  if (!parsed.success) throw new Error(`invalid trusted projects: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  const doc = readDocValue(home);
  const after = [...new Set(parsed.data)];
  const before = doc.trustedProjects ?? [];
  for (const entry of after) {
    const problem = before.includes(entry) || isProjectName(entry) ? undefined : folderProblem(entry, { home: userHome, data: home });
    if (problem !== undefined) throw new Error(problem);
  }
  const next: DocValue = { ...doc, trustedProjects: after };
  writeDoc(home, AUTONOMY_DOC, next);
  audit.append({ actor: who, action: "autonomy.trusted", detail: { before, after } }, { at: now });
  return after;
}

/** Replace the rule table. Only `source.kind === "human"` may; the caller proves that (write route checks). */
export function saveAutonomy(home: string, source: Source, rules: unknown, now: Date = new Date()): AutonomyRule[] {
  const audit = new AuditLog(home);
  const who = human(audit, source, now);
  const parsed = Doc.shape.rules.safeParse(rules);
  if (!parsed.success) throw new Error(`invalid rules: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  const current = readDocValue(home);
  const before = current.rules as AutonomyRule[];
  const after = parsed.data as AutonomyRule[];
  const next: DocValue = { ...current, rules: after };
  writeDoc(home, AUTONOMY_DOC, next);
  audit.append({ actor: who, action: "autonomy.change", detail: { before: before.map(describeRule), after: after.map(describeRule) } }, { at: now });
  return after;
}
