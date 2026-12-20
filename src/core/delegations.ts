// Delegations (P3-003, P3-031): which lead holds which task, in the control log `delegations`. A running lead
// may not delegate again, except a child task of the task it holds (P7-001, P7-003): the child's record names
// its `parent`, and the level is computed from that chain, never stored. Past MAX_DEPTH, a cycle or the wrong
// asker, the request is refused, audited and writes nothing. The hand-off itself (channel or new session)
// goes through the policy engine (P3-032, P3-033, P7-004); this file only records.
import { AuditLog } from "./audit.ts";
import { appendRecord, readRecords } from "./control.ts";
import type { Source } from "./control.ts";

export const DELEGATION_LOG = "delegations";
export type Via = "channel" | "launch";

export interface Delegation {
  task: string;
  /** A register id (`session:<id>`). */
  lead: string;
  via: Via;
  /** The parent task, for a child task (level 2 or more). */
  parent?: string;
  started: string;
  ended?: string;
  /** Why it ended, when the end record says (P6-153 counts the lead gone with no report). */
  reason?: EndReason;
}

/** Levels of delegation, fixed in the core (board Q7, 15/12/2026). Level 1 has no parent. */
export const MAX_DEPTH = 3;
export const MAX_CHILDREN = 20;
export const MAX_TREE = 100;
export type EndReason = "report" | "cancel" | "gone" | "parent-ended";
const END_REASONS: readonly string[] = ["report", "cancel", "gone", "parent-ended"];
export type RefusalReason = "depth" | "cycle" | "not-a-lead" | "children" | "tree" | "not-marked" | "not-in-team" | "cap";
const TASK_ID = /^t-[0-9a-f]{8}$/;

export class DelegationRefused extends Error {
  readonly reason: RefusalReason;
  constructor(reason: RefusalReason) {
    super(`delegation refused: ${reason}`);
    this.reason = reason;
  }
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
      const parent = typeof d["parent"] === "string" && TASK_ID.test(d["parent"]) ? d["parent"] : undefined;
      all.push({ task: r.id, lead: d["lead"], via: d["via"], ...(parent === undefined ? {} : { parent }), started: r.ts });
    } else if (r.op === "delegation.end" && open !== undefined) {
      open.ended = r.ts;
      if (END_REASONS.includes(d["reason"] as EndReason)) open.reason = d["reason"] as EndReason;
    }
  }
  return all;
}

/** The running delegation of a task, if any. */
export function activeDelegation(home: string, task: string): Delegation | undefined {
  return readDelegations(home).find((d) => d.task === task && d.ended === undefined);
}

/** The register id of an agent source, `session:<id>`, whether or not its id already carries the prefix (#789). */
const registerId = (source: Source): string | undefined =>
  source.kind === "agent" && source.id !== undefined ? `session:${source.id.replace(/^session:/, "")}` : undefined;

/** True when the source is the lead of a running delegation. */
export function isActiveLead(home: string, source: Source): boolean {
  const id = registerId(source);
  return id !== undefined && readDelegations(home).some((d) => d.ended === undefined && d.lead === id);
}

/** The chain from a task up to its root, the task first. Uses the latest delegation of each task. Pure. */
export function chainOf(all: readonly Delegation[], task: string): Delegation[] {
  const chain: Delegation[] = [];
  const seen = new Set<string>();
  for (let t: string | undefined = task; t !== undefined && !seen.has(t); ) {
    seen.add(t);
    const d = all.findLast((x) => x.task === t);
    if (d === undefined) break;
    chain.push(d);
    t = d.parent;
  }
  return chain;
}

/** The level of a delegated task: 1 with no parent, else its parent's level plus one; 0 when never delegated. Pure. */
export function depthOf(all: readonly Delegation[], task: string): number {
  return chainOf(all, task).length;
}

/** Why a child delegation may not start, or undefined when it may. `asker` is the asking register id, if an agent. Pure. */
export function checkChild(all: readonly Delegation[], input: { parent: string; lead: string; asker?: string }): RefusalReason | undefined {
  const chain = chainOf(all, input.parent);
  const holder = chain[0];
  if (holder === undefined || holder.ended !== undefined || (input.asker !== undefined && holder.lead !== input.asker)) return "not-a-lead";
  if (chain.length + 1 > MAX_DEPTH) return "depth";
  if (input.lead === input.asker || chain.some((d) => d.lead === input.lead)) return "cycle";
  if (all.filter((d) => d.parent === input.parent).length >= MAX_CHILDREN) return "children";
  const root = chain.at(-1)!.task;
  if (new Set(all.filter((d) => chainOf(all, d.task).at(-1)?.task === root).map((d) => d.task)).size + 1 > MAX_TREE) return "tree";
  return undefined;
}

/** Audit a refused delegation (`delegation.refused`, the reason only) and throw DelegationRefused. */
export function refuseDelegation(home: string, source: Source, task: string, reason: RefusalReason, now?: Date): never {
  try {
    new AuditLog(home).append({ actor: source.id === undefined ? source.kind : `${source.kind}:${source.id}`, action: "delegation.refused", target: task, detail: { reason } }, now === undefined ? {} : { at: now });
  } catch {
    // silent: the refusal stands even when the audit log cannot take the entry.
  }
  throw new DelegationRefused(reason);
}

/**
 * Record that a task goes to a lead. With no `parent`, a lead source is refused (OneLevelError). With a
 * `parent`, the task is a child of it: checkChild decides, and a refusal is audited and writes nothing.
 */
export function startDelegation(home: string, source: Source, input: { task: string; lead: string; via: Via; parent?: string }, now?: Date): Delegation {
  if (input.parent === undefined && isActiveLead(home, source)) throw new OneLevelError();
  if (!/^session:[A-Za-z0-9-]{1,100}$/.test(input.lead)) throw new Error("the lead is a session of the register");
  if (input.parent !== undefined && (!TASK_ID.test(input.parent) || input.parent === input.task)) throw new Error("the parent is another task id");
  const all = readDelegations(home);
  if (all.some((d) => d.task === input.task && d.ended === undefined)) throw new Error("this task is already with a lead");
  if (input.parent !== undefined) {
    const asker = registerId(source);
    if (source.kind !== "human" && asker === undefined) refuseDelegation(home, source, input.task, "not-a-lead", now);
    const reason = checkChild(all, { parent: input.parent, lead: input.lead, ...(asker === undefined ? {} : { asker }) });
    if (reason !== undefined) refuseDelegation(home, source, input.task, reason, now);
  }
  const data = input.parent === undefined ? { lead: input.lead, via: input.via } : { lead: input.lead, via: input.via, parent: input.parent };
  appendRecord(home, DELEGATION_LOG, { source, op: "delegation.start", id: input.task, data }, now);
  return activeDelegation(home, input.task) as Delegation;
}

/** Record the end of a task's running delegation (report, cancel, lead gone, or its parent ended). */
export function endDelegation(home: string, source: Source, task: string, reason: EndReason, now?: Date): void {
  if (activeDelegation(home, task) === undefined) throw new Error("this task is not with a lead");
  appendRecord(home, DELEGATION_LOG, { source, op: "delegation.end", id: task, data: { reason } }, now);
}
