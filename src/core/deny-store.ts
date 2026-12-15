// The personal deny list in the control state (P2-112, contract docs/design/P2-030-policy-engine.md).
// One document, <home>/control/deny.json: `{ v: 1, entries: [{ tool?, text }] }`, empty at start, for this PC
// only. The policy engine refuses a request whose command text holds an entry's text (and whose tool matches,
// when the entry names one), in both modes. Only the human source changes the list: any other source is
// refused, audited (`policy.refused`) and nothing is written. Each change is audited as `policy.change`
// with the operation, the position and the tool; the entry's text stays out of the audit log.
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";

export const DENY_DOC = "deny";
export const MAX_ENTRIES = 200;

const Entry = z.object({ tool: z.string().trim().min(1).max(200).optional(), text: z.string().trim().min(1).max(300) }).strict();
const Doc = z.object({ v: z.literal(1), entries: z.array(Entry).max(MAX_ENTRIES) });
export type DenyEntry = z.infer<typeof Entry>;

function save(home: string, entries: DenyEntry[]): void {
  const doc: z.infer<typeof Doc> = { v: 1, entries };
  writeDoc(home, DENY_DOC, doc);
}

/** Thrown when a change does not come from the human. */
export class DenyRefused extends Error {
  override name = "DenyRefused";
}

/** The saved list; empty when the file is missing. A damaged file throws: nothing is guessed. */
export function readDeny(home: string): DenyEntry[] {
  const raw = readDoc(home, DENY_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error("the personal deny list is damaged");
  return parsed.data.entries;
}

function human(audit: AuditLog, source: Source, now: Date): string {
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "policy.refused", detail: { reason: "only the human changes the personal deny list" } }, { at: now });
    throw new DenyRefused(`the personal deny list can only be changed by the human, not by ${source.kind}`);
  }
  return who;
}

/** Add one entry at the end. The same tool and text twice is kept once. Returns the list after. */
export function addDeny(home: string, source: Source, entry: unknown, now: Date = new Date()): DenyEntry[] {
  const audit = new AuditLog(home);
  const who = human(audit, source, now);
  const parsed = Entry.safeParse(entry);
  if (!parsed.success) throw new Error(`invalid entry: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  const before = readDeny(home);
  const e = parsed.data;
  if (before.some((x) => x.text === e.text && x.tool === e.tool)) return before;
  if (before.length >= MAX_ENTRIES) throw new Error(`the personal deny list holds at most ${MAX_ENTRIES} entries`);
  const after = [...before, e];
  save(home, after);
  audit.append({ actor: who, action: "policy.change", detail: { list: "deny", op: "add", index: after.length - 1, tool: e.tool ?? "any", count: after.length } }, { at: now });
  return after;
}

/** Remove the entry at `index`, only when its text is still `text` (the list may have changed meanwhile). */
export function removeDeny(home: string, source: Source, index: number, text: string, now: Date = new Date()): DenyEntry[] {
  const audit = new AuditLog(home);
  const who = human(audit, source, now);
  const before = readDeny(home);
  const e = Number.isInteger(index) ? before[index] : undefined;
  if (e === undefined || e.text !== text) throw new Error("that entry is no longer in the list");
  const after = before.filter((_, i) => i !== index);
  save(home, after);
  audit.append({ actor: who, action: "policy.change", detail: { list: "deny", op: "remove", index, tool: e.tool ?? "any", count: after.length } }, { at: now });
  return after;
}
