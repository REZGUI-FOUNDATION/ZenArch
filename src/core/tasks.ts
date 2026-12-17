// Tasks (P3-001, P3-013): ZenArch's own task records, in the control log `tasks` (control.ts). The board
// is a pure fold of the log; each change carries its source. Moves to `done` get the evidence gate of P3-008.
import { randomBytes } from "node:crypto";
import { appendRecord, readRecords } from "./control.ts";
import type { ControlRecord, Source } from "./control.ts";
import { AuditLog } from "./audit.ts";
import { hasProof, readReceipts } from "./receipts.ts";
import { reviewGateRefusal } from "./review-gate.ts";
import { applyStep, STEP_ID, STEP_OPS, stepNoteError, stepTextError } from "./steps.ts";
import type { Step } from "./steps.ts";

export const TASK_LOG = "tasks";
export const STATUSES = ["inbox", "ready", "doing", "waiting", "review", "done", "cancelled"] as const;
export type TaskStatus = (typeof STATUSES)[number];
export type Assignee = { kind: "human" } | { kind: "lead"; agent: string };

export interface Task {
  id: string;
  title: string;
  /** The goal as the human typed it (Markdown). Shown escaped, never run. */
  goal: string;
  status: TaskStatus;
  project?: string;
  assignee?: Assignee;
  /** The recurring template that created it (P3-015). */
  recurring?: string;
  archived: boolean;
  created: string;
  updated: string;
  createdBy: Source;
  /** Set for good when the human closed it with no proof (P3-061, board answer Q8). */
  noEvidence?: true;
  /** Human steps (P3-051), oldest first; absent when the task never had one. */
  steps?: Step[];
}

export interface TaskFields { title?: string; goal?: string; project?: string; assignee?: Assignee | null }

export const MAX_TITLE = 200;
export const MAX_GOAL = 16 * 1024;
export const MAX_PROJECT = 500;
const TASK_ID = /^t-[0-9a-f]{8}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

const isStatus = (v: unknown): v is TaskStatus => typeof v === "string" && (STATUSES as readonly string[]).includes(v);

function isAssignee(v: unknown): v is Assignee {
  if (typeof v !== "object" || v === null) return false;
  const a = v as Record<string, unknown>;
  return a["kind"] === "human" ? Object.keys(a).length === 1 : a["kind"] === "lead" && typeof a["agent"] === "string" && a["agent"] !== "" && a["agent"].length <= 200;
}

/** The checked fields, or a plain sentence saying what is wrong. Pure. */
export function checkFields(v: unknown, creating: boolean): TaskFields | { error: string } {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { error: "the task is not an object" };
  const f = v as Record<string, unknown>;
  const out: TaskFields = {};
  if (f["title"] !== undefined || creating) {
    const t = typeof f["title"] === "string" ? f["title"].trim() : undefined;
    if (t === undefined || t === "" || t.length > MAX_TITLE || CONTROL.test(t)) return { error: `the title is 1 to ${MAX_TITLE} characters on one line` };
    out.title = t;
  }
  if (f["goal"] !== undefined) {
    if (typeof f["goal"] !== "string" || f["goal"].length > MAX_GOAL) return { error: `the goal is text of at most ${MAX_GOAL} characters` };
    out.goal = f["goal"];
  }
  if (f["project"] !== undefined) {
    if (typeof f["project"] !== "string" || f["project"].length > MAX_PROJECT || CONTROL.test(f["project"])) return { error: "the project is a folder name on one line" };
    out.project = f["project"];
  }
  if (f["assignee"] !== undefined) {
    if (f["assignee"] !== null && !isAssignee(f["assignee"])) return { error: "the assignee is the human or a lead agent" };
    out.assignee = f["assignee"] as Assignee | null;
  }
  return out;
}

function apply(t: Task, f: TaskFields): void {
  if (f.title !== undefined) t.title = f.title;
  if (f.goal !== undefined) t.goal = f.goal;
  if (f.project !== undefined) t.project = f.project;
  if (f.assignee === null) delete t.assignee;
  else if (f.assignee !== undefined) t.assignee = f.assignee;
}

/** The tasks from the log records, oldest first, and the records that could not be applied. Pure. */
export function foldTasks(records: readonly ControlRecord[]): { tasks: Task[]; problems: string[] } {
  const byId = new Map<string, Task>();
  const problems: string[] = [];
  for (const r of records) {
    const data = (typeof r.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
    const t = byId.get(r.id);
    if (r.op === "task.create") {
      const f = checkFields(data, true);
      const status = data["status"] ?? "inbox";
      if (t !== undefined || "error" in f || !isStatus(status)) { problems.push(`seq ${r.seq}: bad create`); continue; }
      const task: Task = { id: r.id, title: f.title ?? "", goal: f.goal ?? "", status, archived: false, created: r.ts, updated: r.ts, createdBy: r.source };
      apply(task, f);
      if (typeof data["recurring"] === "string") task.recurring = data["recurring"];
      byId.set(r.id, task);
      continue;
    }
    if (t === undefined) { problems.push(`seq ${r.seq}: unknown task ${r.id}`); continue; }
    if (r.op === "task.edit") {
      const f = checkFields(data, false);
      if ("error" in f) { problems.push(`seq ${r.seq}: bad edit`); continue; }
      apply(t, f);
    } else if (r.op === "task.move" && isStatus(data["status"])) {
      t.status = data["status"];
      if (data["status"] === "done" && data["noEvidence"] === true) t.noEvidence = true;
    }
    else if (r.op === "task.archive") t.archived = true;
    else if ((STEP_OPS as readonly string[]).includes(r.op)) {
      const problem = applyStep(t, r);
      if (problem !== undefined) { problems.push(`seq ${r.seq}: ${problem}`); continue; }
    }
    else { problems.push(`seq ${r.seq}: unknown change ${r.op}`); continue; }
    t.updated = r.ts;
  }
  return { tasks: [...byId.values()], problems };
}

/** The current tasks (archived ones included; the caller filters). */
export function readTasks(home: string): { tasks: Task[]; problems: string[] } {
  const read = readRecords(home, TASK_LOG);
  const folded = foldTasks(read.records);
  return { tasks: folded.tasks, problems: [...read.problems, ...folded.problems] };
}

function find(home: string, id: string): Task {
  const t = TASK_ID.test(id) ? readTasks(home).tasks.find((x) => x.id === id) : undefined;
  if (t === undefined) throw new Error("no task has this id");
  return t;
}

/** Create a task; returns it. `status` defaults to inbox. */
export function createTask(home: string, source: Source, input: unknown, extra: { status?: TaskStatus; recurring?: string } = {}, now?: Date): Task {
  const f = checkFields(input, true);
  if ("error" in f) throw new Error(f.error);
  if (f.assignee === null) delete f.assignee;
  const id = `t-${randomBytes(4).toString("hex")}`;
  appendRecord(home, TASK_LOG, { source, op: "task.create", id, data: { ...f, ...extra } }, now);
  return find(home, id);
}

export function editTask(home: string, source: Source, id: string, input: unknown, now?: Date): Task {
  find(home, id);
  const f = checkFields(input, false);
  if ("error" in f) throw new Error(f.error);
  appendRecord(home, TASK_LOG, { source, op: "task.edit", id, data: f }, now);
  return find(home, id);
}

export class NoEvidenceError extends Error {
  constructor() {
    super("no evidence: ZenArch recorded no file edit, command or diff for this task");
  }
}

/** True when a receipt of the task holds at least one proof item ZenArch recorded itself. */
export function taskHasProof(home: string, id: string): boolean {
  return readReceipts(home).receipts.some((r) => r.task === id && hasProof(r.proof));
}

/**
 * Move a task. The done gate (P3-059): a move to done needs a receipt with proof. Without one, a move from
 * any source but the human is refused and audited; the human may close it, and the task keeps the label
 * "closed by you, no evidence" for good (P3-061, board answer Q8).
 */
export function moveTask(home: string, source: Source, id: string, status: unknown, now?: Date): Task {
  const t = find(home, id);
  if (!isStatus(status)) throw new Error(`the status is one of ${STATUSES.join(", ")}`);
  if (t.archived) throw new Error("the task is archived");
  const data: Record<string, unknown> = { status };
  const refuse = (reason: string): void => {
    try {
      new AuditLog(home).append({ actor: source.id === undefined ? source.kind : `${source.kind}:${source.id}`, action: "task.done.refused", target: id, detail: { reason } }, now === undefined ? {} : { at: now });
    } catch {
      // silent: the refusal stands even when the audit log cannot take the entry.
    }
  };
  if (status === "done" && t.status !== "done" && !taskHasProof(home, id)) {
    if (source.kind !== "human") {
      refuse("no evidence");
      throw new NoEvidenceError();
    }
    data["noEvidence"] = true;
  }
  // The review gate (P7-029): off by default; on, a non-human "done" of a delegated task waits for the review.
  const held = status === "done" && t.status !== "done" && source.kind !== "human" ? reviewGateRefusal(home, t) : undefined;
  if (held !== undefined) {
    refuse("review");
    throw new Error(`the review gate holds this task: ${held}`);
  }
  appendRecord(home, TASK_LOG, { source, op: "task.move", id, data }, now);
  return find(home, id);
}

export function archiveTask(home: string, source: Source, id: string, now?: Date): Task {
  find(home, id);
  appendRecord(home, TASK_LOG, { source, op: "task.archive", id }, now);
  return find(home, id);
}

/** Ask the human to do one step of a task; the task waits for it. Returns the task. */
export function openStep(home: string, source: Source, id: string, text: unknown, now?: Date): Task {
  const t = find(home, id);
  const bad = stepTextError(text);
  if (bad !== undefined) throw new Error(bad);
  if (t.archived || t.status === "done" || t.status === "cancelled") throw new Error("the task is closed");
  const step = `s-${randomBytes(4).toString("hex")}`;
  appendRecord(home, TASK_LOG, { source, op: "step.open", id, data: { step, text: (text as string).trim() } }, now);
  return find(home, id);
}

/** The human's answer to an open step: done, or declined with a reason. Any other source is refused. */
export function answerStep(home: string, source: Source, id: string, step: unknown, answer: "done" | "declined", note?: unknown, now?: Date): Task {
  if (source.kind !== "human") throw new Error("only the human closes a step");
  const t = find(home, id);
  if (typeof step !== "string" || !STEP_ID.test(step) || !t.steps?.some((s) => s.id === step && s.state === "open")) throw new Error("no open step with this id");
  const bad = stepNoteError(note);
  if (bad !== undefined) throw new Error(bad);
  appendRecord(home, TASK_LOG, { source, op: `step.${answer}`, id, data: note === undefined || note === "" ? { step } : { step, note } }, now);
  return find(home, id);
}
