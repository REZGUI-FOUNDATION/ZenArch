// The reliability score of an agent (P6-153; design docs/design/P6-150-honest-status.md section 4). Facts
// with their counts, from the tasks, delegations, receipts and review log ZenArch recorded itself, never
// from a model's opinion and never a grade. Pure: nothing is read or stored here.
//   verified   a done task whose receipt holds proof ZenArch recorded (P3-008) and that no review failed
//   claimedOnly a done task with no such proof: the lead's word, or "closed by you, no evidence"
//   sentBacks  times a review sent a task of this agent back (review.sent-back)
//   stops      delegations that ended with the lead gone and no report
// Two more sources of finished work (audit 18/12/2026, board): a done plan step (its task, given to an agent by the
// operation runner, often never moves to done on the board) counts like a done task; a done issue of an agent company
// assigned to an agent counts as finished for that agent, always as a claim: ZenArch holds no proof of it.
// Under MIN_FINISHED finished tasks the answer is "new, no score yet" and the planner treats it as unscored.
import type { ControlRecord } from "./control.ts";
import type { Delegation } from "./delegations.ts";
import { hasProof } from "./receipts.ts";
import type { Receipt } from "./receipts.ts";
import type { Heartbeat } from "./register.ts";
import type { Task } from "./tasks.ts";

export const MIN_FINISHED = 5;

export interface ReliabilityInput {
  tasks: readonly Task[];
  delegations: readonly Delegation[];
  receipts: readonly Receipt[];
  /** Task ids, one entry for each `review.sent-back` record. */
  sentBack: readonly string[];
  /** The time each task last moved to done (ISO), from `doneTimes`. */
  doneAt: ReadonlyMap<string, string>;
  /** Done plan steps (operation runner): who did it, its task, and whether its work receipt holds proof. */
  steps?: readonly StepFact[];
  /** Done issues of an agent company, by register id (`agent:<company>/<agent>`), as its orchestrator counts them. */
  orchestratorDone?: ReadonlyMap<string, number>;
}

export interface StepFact { agent?: string; task?: string; proof: boolean }

export interface Reliability {
  /** Done tasks plus stops: the count the score stands on. */
  finished: number;
  verified: number;
  claimedOnly: number;
  sentBacks: number;
  stops: number;
  /** Of `verified` and `claimedOnly`: done plan steps whose task was not done on the board. */
  planSteps: number;
  /** Of `claimedOnly`: issues the agent company marked done. Its word, never proof. */
  orchestratorDone: number;
  /** Average minutes from the hand-off to done, over the done tasks that had both times; absent when none. */
  avgMinutes?: number;
  /** False under MIN_FINISHED finished tasks: "new, no score yet". */
  scored: boolean;
}

/** When each task last moved to done, from the task log records. Pure. */
export function doneTimes(records: readonly ControlRecord[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of records) {
    const d = typeof r.data === "object" && r.data !== null ? (r.data as Record<string, unknown>) : {};
    if (r.op === "task.move" && d["status"] === "done") out.set(r.id, r.ts);
  }
  return out;
}

/** The ids of the `review.sent-back` records of the review log. Pure. */
export function sentBackTasks(records: readonly ControlRecord[]): string[] {
  return records.filter((r) => r.op === "review.sent-back").map((r) => r.id);
}

/** The register id that did a task: the lead of its last delegation, else the lead it was assigned to; none for a human task. */
function ownerOf(task: Task, delegations: readonly Delegation[]): string | undefined {
  const last = delegations.findLast((d) => d.task === task.id);
  return last?.lead ?? (task.assignee?.kind === "lead" ? task.assignee.agent : undefined);
}

/** A done task counts as verified when a work receipt holds proof and the last review did not fail. */
function isVerified(task: Task, receipts: readonly Receipt[]): boolean {
  if (task.noEvidence === true) return false;
  const mine = receipts.filter((r) => r.task === task.id);
  if (!mine.some((r) => r.review === undefined && hasProof(r.proof))) return false;
  return mine.findLast((r) => r.review?.verdict !== undefined)?.review?.verdict !== "fail";
}

/** The facts of the agents `ids` (one register row, or every row of a role). Pure. */
export function reliabilityOf(ids: readonly string[], input: ReliabilityInput): Reliability {
  const mine = new Set(ids);
  let verified = 0;
  let claimedOnly = 0;
  let sentBacks = 0;
  const minutes: number[] = [];
  for (const t of input.tasks) {
    const owner = ownerOf(t, input.delegations);
    if (owner === undefined || !mine.has(owner)) continue;
    sentBacks += input.sentBack.filter((id) => id === t.id).length;
    if (t.status !== "done") continue;
    if (isVerified(t, input.receipts)) verified += 1;
    else claimedOnly += 1;
    const first = input.delegations.find((d) => d.task === t.id);
    const end = Date.parse(input.doneAt.get(t.id) ?? "");
    const start = Date.parse(first?.started ?? "");
    if (!Number.isNaN(end) && !Number.isNaN(start) && end >= start) minutes.push((end - start) / 60_000);
  }
  const doneTasks = new Set(input.tasks.filter((t) => t.status === "done").map((t) => t.id));
  let planSteps = 0;
  for (const s of input.steps ?? []) {
    if (s.task !== undefined && doneTasks.has(s.task)) continue; // counted above with its task
    const task = s.task === undefined ? undefined : input.tasks.find((t) => t.id === s.task);
    const owner = s.agent ?? (task === undefined ? undefined : ownerOf(task, input.delegations));
    if (owner === undefined || !mine.has(owner)) continue;
    planSteps += 1;
    if (s.proof) verified += 1;
    else claimedOnly += 1;
  }
  let orchestratorDone = 0;
  for (const id of mine) orchestratorDone += input.orchestratorDone?.get(id) ?? 0;
  claimedOnly += orchestratorDone;
  const stops = input.delegations.filter((d) => mine.has(d.lead) && d.reason === "gone").length;
  const finished = verified + claimedOnly + stops;
  return {
    finished, verified, claimedOnly, sentBacks, stops, planSteps, orchestratorDone,
    ...(minutes.length === 0 ? {} : { avgMinutes: Math.round(minutes.reduce((a, b) => a + b, 0) / minutes.length) }),
    scored: finished >= MIN_FINISHED,
  };
}

/** A register row as the planner sees it when it picks `who.kind: any` (P7-090). */
export interface Candidate {
  id: string;
  /** The role the orchestrator gives the agent; a row with none (an interactive session) can take any role. */
  role?: string;
  kind: "session" | "company-agent" | "bot";
  heartbeat: Heartbeat;
  ended: boolean;
  /** A session needs the human's "may lead" mark; no agent may lead before. */
  mayLead: boolean;
  /** True when it holds no running task. */
  free: boolean;
  reliability: Reliability;
}

const sameRole = (a: string | undefined, role: string): boolean => a === undefined || a.trim().toLowerCase() === role.trim().toLowerCase();

/** The share of finished tasks that are verified, in thousandths so the comparison is exact. */
const rate = (r: Reliability): number => (r.finished === 0 ? 0 : Math.floor((r.verified * 1000) / r.finished));

/**
 * The agent to pick for `role`: among live or quiet rows that may take it (an unknown row is never picked), a scored row beats an unscored one; then the
 * higher verified share, fewer send-backs, fewer stops; ties go to a row with a free lead slot, then the
 * smaller id. Undefined when no row may take the role. Pure.
 */
export function bestFor(role: string, rows: readonly Candidate[]): Candidate | undefined {
  const ok = rows.filter((r) => !r.ended && r.heartbeat !== "gone" && r.heartbeat !== "unknown" && r.kind !== "bot" && (r.kind === "company-agent" || r.mayLead) && sameRole(r.role, role));
  return ok.toSorted((a, b) => {
    const [x, y] = [a.reliability, b.reliability];
    return Number(y.scored) - Number(x.scored)
      || (x.scored && y.scored ? rate(y) - rate(x) || x.sentBacks - y.sentBacks || x.stops - y.stops : 0)
      || Number(b.free) - Number(a.free)
      || a.id.localeCompare(b.id);
  })[0];
}
