// The review step (P7-020, P7-022, board Q8): a reviewer that did not do the work looks at a task before it
// is done. ZenArch never picks one by itself: the human assigns it (the control log `reviews`, op
// `review.assign`), and ZenArch may only propose the project's default from `review.json`. A reviewer is the
// human, or a register session marked "may lead" that holds no delegation in the task's tree (not the lead,
// not a lead below it, not a lead above it). The verdict comes only from the assigned reviewer and is kept
// in a new receipt (action `task.review`) with the checks by rule; receipts stay write-once.
import { AuditLog } from "./audit.ts";
import { appendRecord, readRecords } from "./control.ts";
import type { Source } from "./control.ts";
import { chainOf, readDelegations } from "./delegations.ts";
import type { Delegation } from "./delegations.ts";
import { mayLead } from "./leads.ts";
import { readReceipts, writeReceipt } from "./receipts.ts";
import type { Receipt } from "./receipts.ts";
import { runChecks } from "./review-checks.ts";
import { readReview } from "./review.ts";
import { readTasks } from "./tasks.ts";

export const REVIEW_LOG = "reviews";
export const MAX_REASONS = 2000;
const SESSION = /^session:[A-Za-z0-9-]{1,100}$/;

const actorOf = (s: Source): string => (s.id === undefined ? s.kind : `${s.kind}:${s.id}`);

/** Every lead that holds a delegation in the task's tree: its chain up and every task below it. Pure. */
export function treeLeads(all: readonly Delegation[], task: string): Set<string> {
  const leads = new Set(chainOf(all, task).map((d) => d.lead));
  for (const d of all) if (chainOf(all, d.task).some((x) => x.task === task)) leads.add(d.lead);
  return leads;
}

/** Why this reviewer may not review this task, or undefined when it may. `marked` says "may lead". Pure. */
export function reviewerRefusal(all: readonly Delegation[], task: string, reviewer: string, marked: boolean): string | undefined {
  if (reviewer === "human") return undefined;
  if (!SESSION.test(reviewer)) return "the reviewer is the human or a session of the register";
  if (!marked) return "the reviewer is not marked \"may lead\"";
  if (treeLeads(all, task).has(reviewer)) return "the reviewer did part of the work";
  return undefined;
}

/** The reviewer ZenArch may propose for a project: the human's default from review.json, never its own pick. */
export function proposedReviewer(home: string, project: string | undefined): string | undefined {
  return project === undefined ? undefined : readReview(home).reviewers[project];
}

/** The reviewer the human assigned last to this task, if any. Records from another source are skipped. */
export function assignedReviewer(home: string, task: string): string | undefined {
  const r = readRecords(home, REVIEW_LOG).records.findLast((x) => x.id === task && x.op === "review.assign" && x.source.kind === "human");
  const d = (typeof r?.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
  return typeof d["reviewer"] === "string" ? d["reviewer"] : undefined;
}

/** Assign the reviewer of a task; only the human may. Audited `review.assign`. */
export function assignReviewer(home: string, source: Source, task: string, reviewer: unknown, now: Date = new Date()): void {
  if (source.kind !== "human") throw new Error("only the human assigns a reviewer");
  if (!readTasks(home).tasks.some((t) => t.id === task)) throw new Error("no task with this id");
  if (typeof reviewer !== "string") throw new Error("the reviewer is the human or a session of the register");
  const why = reviewerRefusal(readDelegations(home), task, reviewer, reviewer !== "human" && mayLead(home, reviewer));
  if (why !== undefined) throw new Error(why);
  appendRecord(home, REVIEW_LOG, { source, op: "review.assign", id: task, data: { reviewer } }, now);
  new AuditLog(home).append({ actor: "board", action: "review.assign", target: task, detail: { reviewer } }, { at: now });
}

/** The latest receipt of the task that is not a review: the work under review. */
function lastWork(home: string, task: string): Receipt | undefined {
  return readReceipts(home).receipts.findLast((r) => r.task === task && r.review === undefined);
}

/**
 * Keep the verdict of the assigned reviewer in a new receipt, with the checks of the work's last receipt.
 * Any other source is refused and audited (`review.refused`). Returns the receipt.
 */
export function recordVerdict(home: string, source: Source, input: { task: string; verdict: unknown; reasons: unknown }, now: Date = new Date()): Receipt {
  const by = source.kind === "human" ? "human" : source.kind === "agent" && source.id !== undefined ? `session:${source.id}` : undefined;
  const assigned = assignedReviewer(home, input.task);
  if (by === undefined || assigned === undefined || by !== assigned) {
    new AuditLog(home).append({ actor: actorOf(source), action: "review.refused", target: input.task, detail: { reason: "not the assigned reviewer" } }, { at: now });
    throw new Error("only the assigned reviewer gives the verdict");
  }
  if (input.verdict !== "pass" && input.verdict !== "fail") throw new Error("the verdict is pass or fail");
  if (typeof input.reasons !== "string" || input.reasons.length > MAX_REASONS) throw new Error(`the reasons are at most ${MAX_REASONS} characters`);
  const task = readTasks(home).tasks.find((t) => t.id === input.task);
  const work = lastWork(home, input.task);
  const checks = work === undefined ? [] : runChecks(work.proof, { ...(task?.project === undefined ? {} : { folder: task.project }), testCommands: readReview(home).testCommands });
  const receipt = writeReceipt(home, {
    task: input.task, action: "task.review", askedBy: { kind: "human" }, ran: { kind: "review", target: by },
    claim: { summary: `${by}: ${input.verdict}`, report: input.reasons }, proof: { files: [], commands: [] }, effect: `review: ${input.verdict}`, undo: "none",
    review: { checks, verdict: input.verdict, by },
  }, now);
  new AuditLog(home).append({ actor: actorOf(source), action: "task.review", target: input.task, detail: { verdict: input.verdict, receipt: receipt.id } }, { at: now });
  return receipt;
}
