// The bots lead mark (task P6-025, design docs/design/P6-021-bots-lead.md).
// One control document, <home>/control/bots-lead.json { v: 1, lead?, marked? }. At most one agent leads the
// bots, and only one that already carries a "may lead" mark (leads.ts). Only the human sets or clears it;
// every change and every refusal is audited. The mark gives chat messages, never a permission.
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

function refuse(home: string, source: Source, reason: string, now: Date): never {
  new AuditLog(home).append({ actor: `${source.kind}${source.id ? `:${source.id}` : ""}`, action: "bots-lead.refused", detail: { reason } }, { at: now });
  throw new Error(reason);
}

/** Mark one agent to lead the bots (it replaces the old mark), or clear the mark with `undefined`. Human only. */
export function setBotsLead(home: string, source: Source, id: unknown, now: Date = new Date()): BotsLead | undefined {
  if (source.kind !== "human") refuse(home, source, `only the human marks the bots lead, not ${source.kind}`, now);
  if (id === undefined) {
    if (saved(home) === undefined) return undefined;
    writeDoc(home, BOTS_LEAD_DOC, { v: 1 });
    new AuditLog(home).append({ actor: "human", action: "bots-lead.clear" }, { at: now });
    return undefined;
  }
  if (typeof id !== "string" || !mayLead(home, id)) refuse(home, source, "only an agent with a may-lead mark can lead the bots", now);
  const mark: BotsLead = { lead: id, marked: now.toISOString() };
  writeDoc(home, BOTS_LEAD_DOC, { v: 1, ...mark });
  new AuditLog(home).append({ actor: "human", action: "bots-lead.set", target: id }, { at: now });
  return mark;
}
