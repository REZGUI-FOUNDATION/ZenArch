// The lead cap (P3-009, P3-064): how many delegated leads may work at once. Kept in the control document
// `limits.json` as { v: 1, leads }. Until the measured default is chosen (P3-066, P3-067, board answer Q9)
// the cap is 1, the safest value. Only the human changes it. Work over the cap is not refused: it stays
// ready in the agent's queue and is handed out when a lead ends. The cap is a limit, never a permission.
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";
import { readDelegations } from "./delegations.ts";

export const LIMITS_DOC = "limits";
export const DEFAULT_LEADS = 1;
/** A sanity bound for the setting, not a recommendation. */
export const MAX_LEADS_SETTING = 16;

const isCap = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_LEADS_SETTING;

/** The cap; a missing, broken or out-of-range document gives the default. */
export function readLeadCap(home: string): number {
  const doc = readDoc(home, LIMITS_DOC);
  const leads = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>)["leads"] : undefined;
  return isCap(leads) ? leads : DEFAULT_LEADS;
}

/** Change the cap. Only the human may; returns the old and new values. */
export function setLeadCap(home: string, source: Source, leads: unknown): { from: number; to: number } {
  if (source.kind !== "human") throw new Error("only the human changes the lead cap");
  if (!isCap(leads)) throw new Error(`the lead cap is a whole number from 1 to ${MAX_LEADS_SETTING}`);
  const from = readLeadCap(home);
  const doc = { v: 1, leads };
  writeDoc(home, LIMITS_DOC, doc);
  return { from, to: leads };
}

/** How many more leads may start now: the cap minus the running delegations, never below 0. Pure. */
export function freeSlots(cap: number, running: number): number {
  return Math.max(0, cap - running);
}

/** The running delegations and the free slots under the current cap. */
export function leadSlots(home: string): { cap: number; running: number; free: number } {
  const cap = readLeadCap(home);
  const running = readDelegations(home).filter((d) => d.ended === undefined).length;
  return { cap, running, free: freeSlots(cap, running) };
}
