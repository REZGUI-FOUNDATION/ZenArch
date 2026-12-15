// Autonomy rules in the control state (task P4-034, design docs/design/P4-005-autonomy.md).
// One document, <home>/control/autonomy.json, never touched by an index rebuild. The system never grants
// itself a permission: a change is accepted only from the human source; a change asked by an agent, an
// automation or a device is refused, audited (`autonomy.refused`) and nothing is written. Every accepted
// change is audited (`autonomy.change`) with the rules before and after, as plain text.
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { ACTION_KINDS, type AutonomyRule, describeRule } from "./autonomy.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";

export const AUTONOMY_DOC = "autonomy";
const NAME = z.string().min(1).max(200);
const Rule = z.object({ agent: NAME.optional(), project: NAME.optional(), kind: z.enum(ACTION_KINDS), decision: z.enum(["allow", "ask", "deny"]) }).strict();
const Doc = z.object({ v: z.literal(1), rules: z.array(Rule).max(500) });

/** Thrown when a change does not come from the human. */
export class AutonomyRefused extends Error {
  override name = "AutonomyRefused";
}

/** The saved rules; none when the file is missing. A damaged file throws: no rule is guessed. */
export function readAutonomy(home: string): AutonomyRule[] {
  const raw = readDoc(home, AUTONOMY_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error(`the autonomy rules are damaged: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return parsed.data.rules as AutonomyRule[];
}

/** Replace the rule table. Only `source.kind === "human"` may; the caller proves that (write route checks). */
export function saveAutonomy(home: string, source: Source, rules: unknown, now: Date = new Date()): AutonomyRule[] {
  const audit = new AuditLog(home);
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "autonomy.refused", detail: { reason: "only the human changes autonomy" } }, { at: now });
    throw new AutonomyRefused(`autonomy can only be changed by the human, not by ${source.kind}`);
  }
  const parsed = Doc.shape.rules.safeParse(rules);
  if (!parsed.success) throw new Error(`invalid rules: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  const before = readAutonomy(home);
  const after = parsed.data as AutonomyRule[];
  const doc: { v: number; rules: AutonomyRule[] } = { v: 1, rules: after };
  writeDoc(home, AUTONOMY_DOC, doc);
  audit.append({ actor: who, action: "autonomy.change", detail: { before: before.map(describeRule), after: after.map(describeRule) } }, { at: now });
  return after;
}
