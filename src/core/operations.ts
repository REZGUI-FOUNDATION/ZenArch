// Linked operations (P7-060, P7-062): steps that belong together, each with a checkpoint and a compensation,
// in the control log `operations`. The state is a pure fold. The human creates an operation, or a lead
// proposes one and the human accepts it; only ZenArch (automation `zenarch`) records how steps and
// compensations went, and only in order. A record that breaks the order is a problem, never applied.
// ZenArch never runs a compensation by itself: each one is proposed and waits for the human (board Q10).
import { randomBytes } from "node:crypto";
import { appendRecord, readRecords } from "./control.ts";
import type { ControlRecord, Source } from "./control.ts";

export const OPERATION_LOG = "operations";
export const MAX_STEPS = 20;
const MAX_TEXT = 200;
const WRITER: Source = { kind: "automation", id: "zenarch" };
const CONTROL = /[\u0000-\u001f\u007f]/;

export interface ActionRef { kind: string; target: string }
export type Compensation = { kind: "git" } | { kind: "action"; action: ActionRef } | { kind: "none"; effect: string };
export type StepState = "waiting" | "running" | "done" | "failed";
export type CompState = "proposed" | "done" | "declined";
export interface Step { id: string; title: string; action: ActionRef; compensation: Compensation; state: StepState; head?: string; receipt?: string; reason?: string; comp?: CompState; compReceipt?: string }
export type OpState = "proposed" | "accepted" | "running" | "compensating" | "done" | "compensated" | "stopped";
export interface Operation { id: string; title: string; state: OpState; steps: Step[]; createdBy: Source; created: string; updated: string }

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= MAX_TEXT && !CONTROL.test(v);
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const ref = (v: unknown): ActionRef | undefined => (isText(obj(v)["kind"]) && isText(obj(v)["target"]) ? { kind: obj(v)["kind"] as string, target: obj(v)["target"] as string } : undefined);

function compensation(v: unknown): Compensation | undefined {
  const c = obj(v);
  if (c["kind"] === "git") return { kind: "git" };
  if (c["kind"] === "none" && isText(c["effect"])) return { kind: "none", effect: c["effect"] };
  const action = c["kind"] === "action" ? ref(c["action"]) : undefined;
  return action === undefined ? undefined : { kind: "action", action };
}

/** The checked title and steps of a new operation, or a sentence saying what is wrong. Pure. */
export function checkPlan(v: unknown): { title: string; steps: Step[] } | { error: string } {
  const p = obj(v);
  if (!isText(p["title"])) return { error: `the title is 1 to ${MAX_TEXT} characters on one line` };
  const raw = p["steps"];
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_STEPS) return { error: `1 to ${MAX_STEPS} steps` };
  const steps: Step[] = [];
  for (const [i, s] of raw.entries()) {
    const action = ref(obj(s)["action"]);
    const comp = compensation(obj(s)["compensation"]);
    if (!isText(obj(s)["title"]) || action === undefined || comp === undefined) return { error: `step ${i + 1} needs a title, an action { kind, target } and a compensation` };
    steps.push({ id: `s${i + 1}`, title: obj(s)["title"] as string, action, compensation: comp, state: "waiting" });
  }
  return { title: p["title"], steps };
}

/** The step a ZenArch record may touch next, and whether the record fits it. */
function applyStep(op: Operation, op_: string, d: Record<string, unknown>): string | undefined {
  const step = op.steps.find((s) => s.id === d["step"]);
  if (step === undefined) return "no such step";
  const firstWaiting = op.steps.find((s) => s.state === "waiting");
  const lastOpen = [...op.steps].reverse().find((s) => s.state === "done" && s.comp !== "done" && s.comp !== "declined");
  switch (op_) {
    case "op.step.start":
      if ((op.state !== "accepted" && op.state !== "running") || step !== firstWaiting || op.steps.some((s) => s.state === "running")) return "out of order";
      step.state = "running";
      if (typeof d["head"] === "string" && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(d["head"])) step.head = d["head"];
      op.state = "running";
      return undefined;
    case "op.step.done":
    case "op.step.failed":
      if (step.state !== "running") return "the step is not running";
      if (op_ === "op.step.done" && typeof d["receipt"] !== "string") return "a done step names its receipt";
      step.state = op_ === "op.step.done" ? "done" : "failed";
      if (op_ === "op.step.done") step.receipt = d["receipt"] as string;
      else step.reason = isText(d["reason"]) ? d["reason"] : "failed";
      if (step.state === "failed") op.state = "compensating";
      else if (op.steps.every((s) => s.state === "done")) op.state = "done";
      return undefined;
    case "op.compensate.propose":
      if (op.state !== "compensating" || step !== lastOpen || step.comp !== undefined) return "out of order";
      step.comp = "proposed";
      return undefined;
    case "op.compensate.done":
    case "op.compensate.declined":
      if (step.comp !== "proposed") return "no proposal for this step";
      if (op_ === "op.compensate.done" && (step.compensation.kind === "none" || typeof d["receipt"] !== "string")) return "nothing ran for this step";
      step.comp = op_ === "op.compensate.done" ? "done" : "declined";
      if (step.comp === "done") step.compReceipt = d["receipt"] as string;
      if (!op.steps.some((s) => s.state === "done" && s.comp !== "done" && s.comp !== "declined")) op.state = "compensated";
      return undefined;
    default:
      return "unknown change";
  }
}

/** The operations from the log, oldest first, and the records that could not be applied. Pure. */
export function foldOperations(records: readonly ControlRecord[]): { operations: Operation[]; problems: string[] } {
  const ops = new Map<string, Operation>();
  const problems: string[] = [];
  for (const r of records) {
    const d = obj(r.data);
    const op = ops.get(r.id);
    const byZenArch = r.source.kind === WRITER.kind && r.source.id === WRITER.id;
    let error: string | undefined;
    if (r.op === "op.create") {
      const plan = checkPlan(d);
      if (op !== undefined) error = "duplicate operation";
      else if ("error" in plan) error = plan.error;
      else if (r.source.kind !== "human" && r.source.kind !== "agent") error = "only the human or a lead creates an operation";
      else ops.set(r.id, { id: r.id, ...plan, state: r.source.kind === "human" ? "accepted" : "proposed", createdBy: r.source, created: r.ts, updated: r.ts });
    } else if (op === undefined) error = "no such operation";
    else if (r.op === "op.accept") error = r.source.kind !== "human" ? "only the human accepts" : op.state !== "proposed" ? "not a proposal" : ((op.state = "accepted"), undefined);
    else if (r.op === "op.stop") error = r.source.kind !== "human" ? "only the human stops" : ["done", "compensated", "stopped"].includes(op.state) ? "already ended" : ((op.state = "stopped"), undefined);
    else error = !byZenArch ? "only ZenArch records steps" : ["done", "compensated", "stopped"].includes(op.state) ? "already ended" : applyStep(op, r.op, d);
    if (error !== undefined) problems.push(`seq ${r.seq}: ${error}`);
    else if (op !== undefined) op.updated = r.ts;
  }
  return { operations: [...ops.values()], problems };
}

export function readOperations(home: string): { operations: Operation[]; problems: string[] } {
  const read = readRecords(home, OPERATION_LOG);
  const folded = foldOperations(read.records);
  return { operations: folded.operations, problems: [...read.problems, ...folded.problems] };
}

/** Create an operation (the human) or propose one (a lead). Returns its id. */
export function createOperation(home: string, source: Source, plan: unknown, now?: Date): string {
  if (source.kind !== "human" && source.kind !== "agent") throw new Error("only the human or a lead creates an operation");
  const checked = checkPlan(plan);
  if ("error" in checked) throw new Error(checked.error);
  const id = `op-${randomBytes(4).toString("hex")}`;
  appendRecord(home, OPERATION_LOG, { source, op: "op.create", id, data: { title: checked.title, steps: checked.steps.map(({ title, action, compensation }) => ({ title, action, compensation })) } }, now);
  return id;
}

/** The human accepts a proposed operation, or stops one that has not ended. */
export function answerOperation(home: string, source: Source, id: string, answer: "accept" | "stop", now?: Date): Operation {
  if (source.kind !== "human") throw new Error(`only the human may ${answer} an operation`);
  const op = readOperations(home).operations.find((o) => o.id === id);
  if (op === undefined) throw new Error("no such operation");
  if (answer === "accept" ? op.state !== "proposed" : ["done", "compensated", "stopped"].includes(op.state)) throw new Error(answer === "accept" ? "not a proposal" : "already ended");
  appendRecord(home, OPERATION_LOG, { source, op: `op.${answer}`, id }, now);
  return readOperations(home).operations.find((o) => o.id === id)!;
}
