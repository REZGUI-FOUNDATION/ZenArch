// The lead cap (P3-009, P3-064): how many delegated leads may work at once. Kept in the control document
// `limits.json` as { v: 1, leads }. Until the measured default is chosen (P3-066, P3-067, board answer Q9)
// the cap is 1, the safest value. Only the human changes it. Work over the cap is not refused: it stays
// ready in the agent's queue and is handed out when a lead ends. The cap is a limit, never a permission.
// It counts the running leads of every level (P7-001, P7-007): a child task's lead takes a slot like any other.
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";
import { chainOf, readDelegations } from "./delegations.ts";
import type { Delegation } from "./delegations.ts";

export const LIMITS_DOC = "limits";
export const DEFAULT_LEADS = 1;
/** A sanity bound for the setting, not a recommendation. */
export const MAX_LEADS_SETTING = 16;

const isCap = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_LEADS_SETTING;

/** The cap; a missing, wrong-shaped or out-of-range document gives the default. */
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

/**
 * What the dispatcher does with a child task of `parent` (P7-007): start it when a slot is free; keep it
 * queued when a lead outside its own chain may still end and free one; refuse it at once when every running
 * lead is an ancestor of the child, since they wait for it and no slot could ever free up. Pure.
 */
export function childStart(all: readonly Delegation[], cap: number, parent: string): "start" | "queue" | "refuse" {
  const running = all.filter((d) => d.ended === undefined);
  if (freeSlots(cap, running.length) > 0) return "start";
  const ancestors = new Set(chainOf(all, parent).map((d) => d.task));
  return running.every((d) => ancestors.has(d.task)) ? "refuse" : "queue";
}
