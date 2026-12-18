// Linked operations (P7-060, P7-062): steps that belong together, each with a checkpoint and a compensation,
// in the control log `operations`. The state is a pure fold. The human creates an operation, or a lead
// proposes one and the human accepts it; only ZenArch (automation `zenarch`) records how steps and
// compensations went, and only in order. A record that breaks the order is a problem, never applied.
// ZenArch never runs a compensation by itself: each one is proposed and waits for the human (board Q10).
import { randomBytes } from "node:crypto";
import { appendRecord, readRecords } from "./control.ts";
import type { ControlRecord, Source } from "./control.ts";
import { parsePlan, PlanStepSchema, stagesOf } from "./plan.ts";
import type { Plan, PlanStep } from "./plan.ts";

export const OPERATION_LOG = "operations";
export const MAX_STEPS = 20;
const MAX_TEXT = 200;
const WRITER: Source = { kind: "automation", id: "zenarch" };
const CONTROL = /[\u0000-\u001f\u007f]/;

export interface ActionRef { kind: string; target: string }
export type Compensation = { kind: "git" } | { kind: "action"; action: ActionRef } | { kind: "none"; effect: string };
export type StepState = "waiting" | "running" | "checking" | "done" | "failed";
export type CompState = "proposed" | "done" | "declined";
/** What a plan step adds (P7-093): the plan's fields, the try it is on, the task it was given as, the agent chosen, the person's verdict. */
export interface PlanFields { role: PlanStep["role"]; who: PlanStep["who"]; after: string[]; check: PlanStep["check"]; limits: PlanStep["limits"]; attempt?: number; started?: string; task?: string; agent?: string; sentBack?: string; verdict?: "pass" | "fail" }
export interface Step extends Partial<PlanFields> { id: string; title: string; action: ActionRef; compensation: Compensation; state: StepState; head?: string; receipt?: string; reason?: string; comp?: CompState; compReceipt?: string }
export type OpState = "proposed" | "accepted" | "running" | "paused" | "compensating" | "done" | "compensated" | "stopped";
/** Why a plan waits for the person: a step failed twice (ZEN-PLAN-02) or the budget was reached (ZEN-PLAN-03). */
export interface Pause { code: "ZEN-PLAN-02" | "ZEN-PLAN-03"; step?: string; reason: string }
export interface Operation { id: string; title: string; goal?: string; planned?: boolean; project?: string; state: OpState; steps: Step[]; pause?: Pause; createdBy: Source; created: string; updated: string }
const HUMAN_OPS = ["op.stop", "op.resume", "op.step.retry", "op.step.verdict", "op.change"];
const ENDED: readonly OpState[] = ["done", "compensated", "stopped"];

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

/** The checked title and steps of a new operation, or a sentence saying what is wrong. Pure. A step with `after` is a plan step (P7-091). */
export function checkPlan(v: unknown): { title: string; goal?: string; project?: string; planned: boolean; steps: Step[] } | { error: string } {
  const p = obj(v);
  if (!isText(p["title"])) return { error: `the title is 1 to ${MAX_TEXT} characters on one line` };
  const raw = p["steps"];
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_STEPS) return { error: `1 to ${MAX_STEPS} steps` };
  const planned = raw.some((s) => obj(s)["after"] !== undefined);
  let parsed: Plan | undefined;
  if (planned) {
    const r = parsePlan({ goal: typeof p["goal"] === "string" ? p["goal"] : p["title"], steps: raw.map((s) => ({ ...obj(s), action: undefined, compensation: undefined })) });
    if ("errors" in r) return { error: r.errors.join("; ") };
    parsed = r.plan;
  }
  const steps: Step[] = [];
  for (const [i, s] of raw.entries()) {
    const action = ref(obj(s)["action"]);
    const comp = compensation(obj(s)["compensation"]);
    if (!isText(obj(s)["title"]) || action === undefined || comp === undefined) return { error: `step ${i + 1} needs a title, an action { kind, target } and a compensation` };
    const extra = parsed?.steps[i];
    steps.push({ id: extra?.id ?? `s${i + 1}`, title: obj(s)["title"] as string, action, compensation: comp, state: "waiting", ...(extra === undefined ? {} : { role: extra.role, who: extra.who, after: extra.after, check: extra.check, limits: extra.limits }) });
  }
  return { title: p["title"], ...(parsed === undefined ? {} : { goal: parsed.goal }), ...(planned && isText(p["project"]) ? { project: p["project"] } : {}), planned, steps };
}

/** The columns of a planned operation for the board: step ids by stage (P7-091). */
export function stagesOfOperation(op: Pick<Operation, "steps">): string[][] {
  return stagesOf({ steps: op.steps.map((s) => ({ id: s.id, after: s.after ?? [] })) } as Plan);
}

/** The step a ZenArch record may touch next, and whether the record fits it. */
function applyStep(op: Operation, op_: string, d: Record<string, unknown>, ts: string): string | undefined {
  if (op_ === "op.pause") {
    if (!op.planned || (op.state !== "accepted" && op.state !== "running")) return "the operation is not running";
    op.state = "paused";
    op.pause = { code: "ZEN-PLAN-03", reason: isText(d["reason"]) ? d["reason"] : "the budget was reached" };
    return undefined;
  }
  const step = op.steps.find((s) => s.id === d["step"]);
  if (step === undefined) return "no such step";
  const firstWaiting = op.steps.find((s) => s.state === "waiting");
  const lastOpen = [...op.steps].reverse().find((s) => s.state === "done" && s.comp !== "done" && s.comp !== "declined");
  switch (op_) {
    case "op.step.start":
      if (op.planned) {
        if ((op.state !== "accepted" && op.state !== "running") || step.state !== "waiting" || !(step.after ?? []).every((a) => op.steps.find((x) => x.id === a)?.state === "done")) return "out of order";
        step.attempt = 1;
        step.started = ts;
        if (isText(d["task"])) step.task = d["task"];
        if (isText(d["agent"])) step.agent = d["agent"];
      } else if ((op.state !== "accepted" && op.state !== "running") || step !== firstWaiting || op.steps.some((s) => s.state === "running")) return "out of order";
      step.state = "running";
      if (typeof d["head"] === "string" && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(d["head"])) step.head = d["head"];
      op.state = "running";
      return undefined;
    case "op.step.check":
      if (!op.planned || step.state !== "running" || typeof d["receipt"] !== "string") return "the step is not running";
      step.state = "checking";
      step.receipt = d["receipt"];
      return undefined;
    case "op.step.sendback":
      if (!op.planned || (step.state !== "running" && step.state !== "checking") || (step.attempt ?? 1) >= (step.limits?.attempts ?? 1)) return "the step cannot be sent back";
      step.state = "running";
      step.attempt = (step.attempt ?? 1) + 1;
      step.sentBack = isText(d["reason"]) ? d["reason"] : "the check failed";
      step.started = ts;
      delete step.verdict;
      return undefined;
    case "op.step.done":
    case "op.step.failed":
      if (step.state !== "running" && !(op.planned && step.state === "checking")) return "the step is not running";
      if (op_ === "op.step.done" && typeof d["receipt"] !== "string") return "a done step names its receipt";
      step.state = op_ === "op.step.done" ? "done" : "failed";
      if (op_ === "op.step.done") step.receipt = d["receipt"] as string;
      else step.reason = isText(d["reason"]) ? d["reason"] : "failed";
      if (step.state === "failed") {
        // A plan waits for the person; compensations come only if the person stops it.
        if (op.planned) {
          op.state = "paused";
          op.pause = { code: "ZEN-PLAN-02", step: step.id, reason: step.reason ?? "failed" };
        } else op.state = "compensating";
      } else if (op.steps.every((s) => s.state === "done")) op.state = "done";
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

/** The person's records on a plan after it exists: resume, retry a failed step, a verdict, a change, a stop. */
function applyHuman(op: Operation, op_: string, d: Record<string, unknown>): string | undefined {
  if (!op.planned) return op_ === "op.stop" ? stopLegacy(op) : "unknown change";
  const step = op.steps.find((s) => s.id === d["step"]);
  switch (op_) {
    case "op.stop":
      for (const s of op.steps) if (s.state === "running" || s.state === "checking") { s.state = "failed"; s.reason = "stopped"; }
      op.state = op.state !== "compensating" && op.steps.some((s) => s.state === "done") ? "compensating" : "stopped";
      delete op.pause;
      return undefined;
    case "op.resume":
      if (op.state !== "paused" || op.pause?.code !== "ZEN-PLAN-03") return "nothing waits for a resume";
      op.state = "running";
      delete op.pause;
      return undefined;
    case "op.step.retry":
      if (op.state !== "paused" || step === undefined || step.state !== "failed") return "no failed step waits";
      if (d["who"] !== undefined) {
        const w = PlanStepSchema.shape.who.safeParse(d["who"]);
        if (!w.success) return "bad who";
        step.who = w.data;
      }
      step.state = "waiting";
      step.attempt = 0;
      delete step.reason, delete step.receipt, delete step.task, delete step.agent, delete step.sentBack, delete step.verdict;
      op.state = "running";
      delete op.pause;
      return undefined;
    case "op.step.verdict":
      if (step === undefined || (step.state !== "running" && step.state !== "checking") || step.check?.kind !== "human" || (d["verdict"] !== "pass" && d["verdict"] !== "fail")) return "no human check waits";
      step.verdict = d["verdict"];
      if (isText(d["reason"])) step.sentBack = d["reason"];
      return undefined;
    case "op.change": {
      if (!["proposed", "accepted", "running", "paused"].includes(op.state)) return "the plan cannot change now";
      const next = checkPlan({ title: op.title, goal: d["goal"] ?? op.goal, steps: d["steps"] });
      if ("error" in next) return next.error;
      const old = new Map(op.steps.map((s) => [s.id, s]));
      for (const s of op.steps) if (s.state !== "waiting" && s.state !== "failed" && !next.steps.some((n) => n.id === s.id)) return `step ${s.id} already ran and stays`;
      op.steps = next.steps.map((n) => {
        const o = old.get(n.id);
        return o !== undefined && o.state !== "waiting" && o.state !== "failed" ? { ...o, ...n, state: o.state, ...(o.attempt === undefined ? {} : { attempt: o.attempt }), ...(o.task === undefined ? {} : { task: o.task }), ...(o.receipt === undefined ? {} : { receipt: o.receipt }), ...(o.head === undefined ? {} : { head: o.head }), ...(o.comp === undefined ? {} : { comp: o.comp }) } : n;
      });
      if (typeof next.goal === "string") op.goal = next.goal;
      if (op.state === "paused" && op.pause?.code === "ZEN-PLAN-02" && !op.steps.some((s) => s.state === "failed")) { op.state = "running"; delete op.pause; }
      return undefined;
    }
    default:
      return "unknown change";
  }
}

function stopLegacy(op: Operation): undefined {
  op.state = "stopped";
  return undefined;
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
      else if (r.source.kind !== "human" && r.source.kind !== "agent" && !(byZenArch && plan.planned)) error = "only the human or a lead creates an operation (ZenArch only a plan)";
      else ops.set(r.id, { id: r.id, ...plan, state: r.source.kind === "human" ? "accepted" : "proposed", createdBy: r.source, created: r.ts, updated: r.ts });
    } else if (op === undefined) error = "no such operation";
    else if (r.op === "op.accept") error = r.source.kind !== "human" ? "only the human accepts" : op.state !== "proposed" ? "not a proposal" : ((op.state = "accepted"), undefined);
    else if (HUMAN_OPS.includes(r.op)) error = r.source.kind !== "human" ? `only the human records ${r.op}` : ENDED.includes(op.state) ? "already ended" : applyHuman(op, r.op, d);
    else error = !byZenArch ? "only ZenArch records steps" : ENDED.includes(op.state) ? "already ended" : applyStep(op, r.op, d, r.ts);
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
  const checked = checkPlan(plan);
  if ("error" in checked) throw new Error(checked.error);
  if (source.kind !== "human" && source.kind !== "agent" && !(source.kind === "automation" && source.id === WRITER.id && checked.planned)) throw new Error("only the human or a lead creates an operation");
  const id = `op-${randomBytes(4).toString("hex")}`;
  const steps = checked.steps.map(({ id: sid, title, action, compensation, role, who, after, check, limits }) => ({ ...(checked.planned ? { id: sid, role, who, after, check, limits } : {}), title, action, compensation }));
  appendRecord(home, OPERATION_LOG, { source, op: "op.create", id, data: { title: checked.title, ...(checked.goal === undefined ? {} : { goal: checked.goal }), ...(checked.project === undefined ? {} : { project: checked.project }), steps } }, now);
  return id;
}

/** The human accepts a proposed operation, or stops one that has not ended. */
export function answerOperation(home: string, source: Source, id: string, answer: "accept" | "stop", now?: Date): Operation {
  if (source.kind !== "human") throw new Error(`only the human may ${answer} an operation`);
  const op = readOperations(home).operations.find((o) => o.id === id);
  if (op === undefined) throw new Error("no such operation");
  if (answer === "accept" ? op.state !== "proposed" : ENDED.includes(op.state)) throw new Error(answer === "accept" ? "not a proposal" : "already ended");
  appendRecord(home, OPERATION_LOG, { source, op: `op.${answer}`, id }, now);
  return readOperations(home).operations.find((o) => o.id === id)!;
}

/** Write one record on a planned operation: ZenArch's step records or the person's answers. Order is the fold's to judge. */
export function recordOperation(home: string, source: Source, id: string, op: string, data?: unknown, now?: Date): Operation {
  const before = readOperations(home).problems.length;
  appendRecord(home, OPERATION_LOG, { source, op, id, ...(data === undefined ? {} : { data }) }, now);
  const after = readOperations(home);
  const found = after.operations.find((o) => o.id === id);
  if (found === undefined) throw new Error("no such operation");
  if (after.problems.length > before) throw new Error(`not applied: ${after.problems.at(-1)!.replace(/^seq \d+: /, "")}`);
  return found;
}
