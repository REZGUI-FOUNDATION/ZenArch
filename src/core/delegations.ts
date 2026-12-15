// Delegations (P3-003, P3-031): which lead holds which task, in the control log `delegations`. One level:
// a delegation asked by an agent that is itself the lead of a running delegation is refused. The hand-off
// itself (channel or new session) goes through the policy engine (P3-032, P3-033); this file only records.
import { appendRecord, readRecords } from "./control.ts";
import type { Source } from "./control.ts";

export const DELEGATION_LOG = "delegations";
export type Via = "channel" | "launch";

export interface Delegation {
  task: string;
  /** A register id (`session:<id>`). */
  lead: string;
  via: Via;
  started: string;
  ended?: string;
}

export class OneLevelError extends Error {
  constructor() {
    super("one level only: a lead cannot delegate again through ZenArch");
  }
}

/** Every delegation, oldest first. Pure fold of the log; records it cannot apply are skipped. */
export function readDelegations(home: string): Delegation[] {
  const all: Delegation[] = [];
  for (const r of readRecords(home, DELEGATION_LOG).records) {
    const d = (typeof r.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
    const open = all.find((x) => x.task === r.id && x.ended === undefined);
    if (r.op === "delegation.start" && open === undefined && typeof d["lead"] === "string" && (d["via"] === "channel" || d["via"] === "launch")) {
      all.push({ task: r.id, lead: d["lead"], via: d["via"], started: r.ts });
    } else if (r.op === "delegation.end" && open !== undefined) open.ended = r.ts;
  }
  return all;
}

/** The running delegation of a task, if any. */
export function activeDelegation(home: string, task: string): Delegation | undefined {
  return readDelegations(home).find((d) => d.task === task && d.ended === undefined);
}

/** True when the source is the lead of a running delegation. */
export function isActiveLead(home: string, source: Source): boolean {
  return source.kind === "agent" && source.id !== undefined && readDelegations(home).some((d) => d.ended === undefined && d.lead === `session:${source.id}`);
}

/** Record that a task goes to a lead. Throws OneLevelError for a lead source, and refuses a second running one. */
export function startDelegation(home: string, source: Source, input: { task: string; lead: string; via: Via }, now?: Date): Delegation {
  if (isActiveLead(home, source)) throw new OneLevelError();
  if (!/^session:[A-Za-z0-9-]{1,100}$/.test(input.lead)) throw new Error("the lead is a session of the register");
  if (activeDelegation(home, input.task) !== undefined) throw new Error("this task is already with a lead");
  appendRecord(home, DELEGATION_LOG, { source, op: "delegation.start", id: input.task, data: { lead: input.lead, via: input.via } }, now);
  return activeDelegation(home, input.task) as Delegation;
}

/** Record the end of a task's running delegation (report, cancel or lead gone). */
export function endDelegation(home: string, source: Source, task: string, reason: "report" | "cancel" | "gone", now?: Date): void {
  if (activeDelegation(home, task) === undefined) throw new Error("this task is not with a lead");
  appendRecord(home, DELEGATION_LOG, { source, op: "delegation.end", id: task, data: { reason } }, now);
}
