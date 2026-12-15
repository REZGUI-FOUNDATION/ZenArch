// The bots lead mark (task P6-025, design docs/design/P6-021-bots-lead.md).
// One control document, <home>/control/bots-lead.json { v: 1, lead?, marked?, forward? }. At most one agent leads the
// bots, and only one that already carries a "may lead" mark (leads.ts). Only the human sets or clears it;
// every change and every refusal is audited. The mark gives chat messages, never a permission. Forwarding
// free-text chat messages to it (P6-030) is a separate switch, off by default, also for the human only.
import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import { mayLead } from "./leads.ts";

export const BOTS_LEAD_DOC = "bots-lead";

export interface BotsLead { lead: string; marked: string }

/** The saved mark, whatever the may-lead marks say now; undefined when none or damaged. */
function saved(home: string): BotsLead | undefined {
  const doc = readDoc(home, BOTS_LEAD_DOC);
  if (typeof doc !== "object" || doc === null) return undefined;
  const d = doc as Record<string, unknown>;
  return d["v"] === 1 && typeof d["lead"] === "string" && typeof d["marked"] === "string" ? { lead: d["lead"], marked: d["marked"] } : undefined;
}

/** The bots lead now: the saved mark, only while that agent still may lead. */
export function botsLead(home: string): BotsLead | undefined {
  const mark = saved(home);
  return mark !== undefined && mayLead(home, mark.lead) ? mark : undefined;
}

/** True only when the human turned forwarding on. */
export function forwardOn(home: string): boolean {
  const doc = readDoc(home, BOTS_LEAD_DOC);
  return typeof doc === "object" && doc !== null && (doc as Record<string, unknown>)["forward"] === true;
}

const keepForward = (home: string): { forward?: true } => (forwardOn(home) ? { forward: true } : {});

function refuse(home: string, source: Source, reason: string, now: Date): never {
  new AuditLog(home).append({ actor: `${source.kind}${source.id ? `:${source.id}` : ""}`, action: "bots-lead.refused", detail: { reason } }, { at: now });
  throw new Error(reason);
}

/** Mark one agent to lead the bots (it replaces the old mark), or clear the mark with `undefined`. Human only. */
export function setBotsLead(home: string, source: Source, id: unknown, now: Date = new Date()): BotsLead | undefined {
  if (source.kind !== "human") refuse(home, source, `only the human marks the bots lead, not ${source.kind}`, now);
  if (id === undefined) {
    if (saved(home) === undefined) return undefined;
    writeDoc(home, BOTS_LEAD_DOC, { v: 1, ...keepForward(home) });
    new AuditLog(home).append({ actor: "human", action: "bots-lead.clear" }, { at: now });
    return undefined;
  }
  if (typeof id !== "string" || !mayLead(home, id)) refuse(home, source, "only an agent with a may-lead mark can lead the bots", now);
  const mark: BotsLead = { lead: id, marked: now.toISOString() };
  writeDoc(home, BOTS_LEAD_DOC, { v: 1, ...mark, ...keepForward(home) });
  new AuditLog(home).append({ actor: "human", action: "bots-lead.set", target: id }, { at: now });
  return mark;
}

/** Turn forwarding of free-text chat messages to the bots lead on or off. Human only, audited. */
export function setBotsForward(home: string, source: Source, on: boolean, now: Date = new Date()): void {
  if (source.kind !== "human") refuse(home, source, `only the human turns forwarding on or off, not ${source.kind}`, now);
  const mark = saved(home);
  writeDoc(home, BOTS_LEAD_DOC, { v: 1, ...(mark ?? {}), ...(on ? { forward: true } : {}) });
  new AuditLog(home).append({ actor: "human", action: "bots-lead.forward", detail: { on } }, { at: now });
}
