// "May lead" marks (P3-002, P3-025): which agents of the register may take delegated work. Kept in the
// control document `leads.json` as { v: 1, leads: { <register id>: { marked } } }. No agent may lead before
// the human marks it (board answer Q4, 15/12/2026), and only the human sets or clears a mark.
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";

export const LEADS_DOC = "leads";
/** A register id: `session:<id>` or `agent:<company>/<agent>` (register.ts). */
const REGISTER_ID = /^(session:[A-Za-z0-9-]{1,100}|agent:[^\s/]{1,200}\/[^\s]{1,200})$/;
const MAX_LEADS = 1000;

export interface LeadMark { marked: string }

/** The marks by register id; a missing or wrong-shaped document means no agent may lead. */
export function readLeads(home: string): Record<string, LeadMark> {
  const doc = readDoc(home, LEADS_DOC);
  const leads = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>)["leads"] : undefined;
  if (typeof leads !== "object" || leads === null || Array.isArray(leads)) return {};
  const out: Record<string, LeadMark> = {};
  for (const [id, mark] of Object.entries(leads)) {
    const at = typeof mark === "object" && mark !== null ? (mark as Record<string, unknown>)["marked"] : undefined;
    if (REGISTER_ID.test(id) && typeof at === "string") out[id] = { marked: at };
  }
  return out;
}

export function mayLead(home: string, id: string): boolean {
  return Object.hasOwn(readLeads(home), id);
}

/** Set or clear the mark of one agent. Only the human may; returns whether it changed anything. */
export function setLeadMark(home: string, source: Source, id: unknown, may: unknown, now: Date = new Date()): boolean {
  if (source.kind !== "human") throw new Error("only the human marks who may lead");
  if (typeof id !== "string" || !REGISTER_ID.test(id)) throw new Error("the agent is a register id");
  if (typeof may !== "boolean") throw new Error("may is true or false");
  const leads = readLeads(home);
  if (may === Object.hasOwn(leads, id)) return false;
  if (may) {
    if (Object.keys(leads).length >= MAX_LEADS) throw new Error(`at most ${MAX_LEADS} agents may lead`);
    leads[id] = { marked: now.toISOString() };
  } else delete leads[id];
  const doc = { v: 1, leads };
  writeDoc(home, LEADS_DOC, doc);
  return true;
}
