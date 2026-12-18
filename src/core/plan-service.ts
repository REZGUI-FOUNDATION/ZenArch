// What the plan routes do, without the HTTP (P7-094): make a plan an operation, accept it, change it, stop it,
// answer a step, and the view of a plan for the board. A plan is a linked operation (P7-060) in the control
// log `operations`: ZenArch creates it as a proposal, the person accepts (in godmode the route accepts at once),
// and only the person changes, stops, resumes or answers. The runner (operation-runner.ts) does the rest.
import type { Source } from "./control.ts";
import { answerOperation, createOperation, readOperations, recordOperation, stagesOfOperation } from "./operations.ts";
import type { Operation } from "./operations.ts";
import { planReport } from "./operation-runner.ts";
import { diffPlans, operationToPlan, parsePlan, planToOperation } from "./plan.ts";
import type { Plan } from "./plan.ts";
import { clearProblem } from "./problem-log.ts";
import { readReceipts } from "./receipts.ts";
import { readPolicy } from "./policy-store.ts";

const HUMAN: Source = { kind: "human" };
const ZENARCH: Source = { kind: "automation", id: "zenarch" };

/** Godmode, as the policy reads it. A damaged policy reads as normal mode: the plan then waits for the person. */
export function godmodeOn(home: string): boolean {
  try {
    return readPolicy(home).godmode;
  } catch {
    return false; // silent: damaged policy means the safe mode (the plan waits for a yes); the policy engine itself refuses on a damaged document
  }
}

/** Keep a plan as a proposed operation. Returns its id. */
export function proposePlan(home: string, plan: Plan, project?: string, now?: Date): string {
  return createOperation(home, ZENARCH, { ...planToOperation(plan), ...(project === undefined ? {} : { project }) }, now);
}

/** The person accepts; the plan can then run. */
export function acceptPlan(home: string, id: string): Operation {
  return answerOperation(home, HUMAN, id, "accept");
}

export type ChangeResult = { op: Operation; changes: string[] } | { needsConfirm: true; changes: string[] };

/**
 * Change a plan (P7-094). Before acceptance it is free; after it the person must confirm (`confirm: true`), and
 * without it nothing is written and the difference is returned to show. Steps that already ran stay as they are.
 */
export function changePlan(home: string, id: string, next: unknown, confirm: boolean): ChangeResult {
  const op = readOperations(home).operations.find((o) => o.id === id);
  if (op === undefined || op.planned !== true) throw new Error("no such plan");
  const parsed = parsePlan(next);
  if ("errors" in parsed) throw Object.assign(new Error(parsed.errors.slice(0, 3).join("; ")), { name: "BadPlan" });
  const changes = diffPlans(operationToPlan(op), parsed.plan);
  if (op.state !== "proposed" && !confirm) return { needsConfirm: true, changes };
  const body = planToOperation(parsed.plan);
  const updated = recordOperation(home, HUMAN, id, "op.change", { goal: body.goal, steps: body.steps });
  return { op: updated, changes };
}

export function stopPlan(home: string, id: string): Operation {
  return answerOperation(home, HUMAN, id, "stop");
}

export type StepAnswer = "resume" | "retry" | "pass" | "fail";
/** The person answers what a plan waits for: resume after a budget, retry a failed step (maybe with another agent), or a verdict on a human check. */
export function answerPlan(home: string, id: string, input: { answer: StepAnswer; step?: string; who?: unknown; reason?: unknown }): Operation {
  const data = { ...(input.step === undefined ? {} : { step: input.step }), ...(input.who === undefined ? {} : { who: input.who }), ...(typeof input.reason === "string" ? { reason: input.reason.slice(0, 200) } : {}) };
  const name = input.answer === "resume" ? "op.resume" : input.answer === "retry" ? "op.step.retry" : "op.step.verdict";
  const op = recordOperation(home, HUMAN, id, name, name === "op.step.verdict" ? { ...data, verdict: input.answer } : data);
  if (!op.steps.some((s) => s.state === "failed") && op.state !== "paused") clearProblem("ZEN-PLAN-02");
  if (op.state !== "paused") clearProblem("ZEN-PLAN-03");
  return op;
}

/** One plan as the board draws it: the steps with their state, the columns, what it waits for, and the report once done. */
export function planView(home: string, op: Operation, receipts = readReceipts(home).receipts): Record<string, unknown> {
  const byId = new Map(receipts.map((r) => [r.id, r]));
  return {
    id: op.id, title: op.title, goal: op.goal ?? op.title, state: op.state, created: op.created, updated: op.updated,
    ...(op.pause === undefined ? {} : { pause: op.pause }),
    stages: stagesOfOperation(op),
    steps: op.steps.map((s) => ({
      id: s.id, title: s.title, role: s.role, who: s.who, after: s.after, check: s.check, limits: s.limits, state: s.state,
      ...(s.attempt === undefined ? {} : { attempt: s.attempt }), ...(s.task === undefined ? {} : { task: s.task }), ...(s.agent === undefined ? {} : { agent: s.agent }),
      ...(s.receipt === undefined ? {} : { receipt: s.receipt }), ...(s.sentBack === undefined ? {} : { sentBack: s.sentBack }), ...(s.reason === undefined ? {} : { reason: s.reason }),
      ...(s.verdict === undefined ? {} : { verdict: s.verdict }), ...(s.started === undefined ? {} : { started: s.started }), ...(s.comp === undefined ? {} : { comp: s.comp }),
    })),
    ...(op.state === "done" || op.state === "stopped" || op.state === "compensated" ? { report: planReport(op, byId) } : {}),
  };
}

/** Every plan, newest first. */
export function plansView(home: string): Record<string, unknown>[] {
  const receipts = readReceipts(home).receipts;
  return readOperations(home).operations.filter((o) => o.planned === true).reverse().map((o) => planView(home, o, receipts));
}
