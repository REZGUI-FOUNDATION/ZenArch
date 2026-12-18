// The plan of a goal (P7-090, P7-091): what the connected model must give back, its checks, its columns and
// its shape as a linked operation (P7-060). The model writes the plan; ZenArch only checks it against this
// schema and draws it (no model here, no language reading). Everything in this file is pure.
import { z } from "zod";

export const MAX_PLAN_STEPS = 20;
export const MAX_ATTEMPTS = 2;
/** Eight hours for one step. */
export const MAX_MINUTES = 8 * 60;
export const DEFAULT_MINUTES = 60;
const MAX_TITLE = 200;
const MAX_GOAL = 2000;
const MAX_DETAIL = 500;
const CONTROL = /[\u0000-\u001f\u007f]/;

export const ROLES = ["research", "design", "build", "test", "review", "write", "human", "other"] as const;
export const WHO_KINDS = ["agent", "team", "human", "any"] as const;
export const CHECK_KINDS = ["tests", "file", "review", "human"] as const;
export type Role = (typeof ROLES)[number];
/** A step id: lower-case, short, one word. */
export const STEP_ID = /^[a-z][a-z0-9-]{0,19}$/;

const line = (max: number) => z.string().trim().min(1).max(max).refine((s) => !CONTROL.test(s), "one line");

export const PlanStepSchema = z.object({
  id: z.string().regex(STEP_ID, "a short lower-case id"),
  title: line(MAX_TITLE),
  role: z.enum(ROLES),
  who: z.object({ kind: z.enum(WHO_KINDS), id: line(100).optional() }).default({ kind: "any" }),
  after: z.array(z.string()).default([]),
  check: z.object({ kind: z.enum(CHECK_KINDS), detail: z.string().max(MAX_DETAIL).default("") }),
  // Numbers are range-checked by checkPlan, so the sentence says the limit.
  limits: z.object({ minutes: z.number().int().default(DEFAULT_MINUTES), attempts: z.number().int().default(MAX_ATTEMPTS) }).default({ minutes: DEFAULT_MINUTES, attempts: MAX_ATTEMPTS }),
});
export const PlanSchema = z.object({ goal: z.string().trim().min(1).max(MAX_GOAL), steps: z.array(PlanStepSchema) });

export type PlanStep = z.infer<typeof PlanStepSchema>;
export type Plan = z.infer<typeof PlanSchema>;

/** The sentences of a failed parse, each with where it is ("steps.2.role: ..."). */
function issues(error: z.ZodError): string[] {
  return error.issues.slice(0, 10).map((i) => `${i.path.join(".") || "plan"}: ${i.message}`);
}

/**
 * The problems of a plan beyond its shape: the limits, an `after` that is not an earlier step (no loops, no
 * unknown id), a repeated id, and, when `known` is given, a `who.id` that is not a known agent or team. Pure.
 */
export function checkPlan(plan: Plan, known?: { ids: ReadonlySet<string> }): string[] {
  const out: string[] = [];
  if (plan.steps.length === 0) out.push(`the plan needs at least 1 step`);
  if (plan.steps.length > MAX_PLAN_STEPS) out.push(`at most ${MAX_PLAN_STEPS} steps (this plan has ${plan.steps.length})`);
  const seen = new Set<string>();
  for (const s of plan.steps) {
    if (seen.has(s.id)) out.push(`step id ${s.id} is used twice`);
    for (const a of s.after) {
      if (a === s.id) out.push(`step ${s.id} waits for itself`);
      else if (!seen.has(a)) out.push(`step ${s.id}: after ${a} is not an earlier step`);
    }
    if (new Set(s.after).size !== s.after.length) out.push(`step ${s.id}: after names a step twice`);
    if (s.limits.attempts < 1 || s.limits.attempts > MAX_ATTEMPTS) out.push(`step ${s.id}: attempts is 1 to ${MAX_ATTEMPTS}`);
    if (s.limits.minutes < 1 || s.limits.minutes > MAX_MINUTES) out.push(`step ${s.id}: minutes is 1 to ${MAX_MINUTES} (8 hours)`);
    if (s.who.kind === "human" && s.who.id !== undefined) out.push(`step ${s.id}: a human step has no id`);
    if ((s.who.kind === "agent" || s.who.kind === "team") && s.who.id !== undefined && known !== undefined && !known.ids.has(s.who.id)) out.push(`step ${s.id}: ${s.who.id} is not a known ${s.who.kind}`);
    if (s.who.kind === "any" && s.who.id !== undefined) out.push(`step ${s.id}: "any" has no id`);
    if (s.check.kind === "file" && s.check.detail.trim() === "") out.push(`step ${s.id}: a file check names the file in detail`);
    if ((s.role === "human" || s.who.kind === "human") && s.check.kind === "tests") out.push(`step ${s.id}: a human step is checked by a file, a review or the person`);
    seen.add(s.id);
  }
  return out;
}

/** The plan from the model's text object: the checked plan, or the sentences saying what to fix. Pure. */
export function parsePlan(value: unknown, known?: { ids: ReadonlySet<string> }): { plan: Plan } | { errors: string[] } {
  const parsed = PlanSchema.safeParse(value);
  if (!parsed.success) return { errors: issues(parsed.error) };
  const errors = checkPlan(parsed.data, known);
  return errors.length > 0 ? { errors } : { plan: parsed.data };
}

/** The columns of the board: a step sits one column right of the last step it needs. Ids in order. Pure. */
export function stagesOf(plan: Pick<Plan, "steps">): string[][] {
  const column = new Map<string, number>();
  const columns: string[][] = [];
  for (const s of plan.steps) {
    const c = s.after.reduce((n, a) => Math.max(n, (column.get(a) ?? -1) + 1), 0);
    column.set(s.id, c);
    (columns[c] ??= []).push(s.id);
  }
  return columns;
}

/** One step as the operation keeps it: the plan's fields, a delegation as its action, and a git undo. */
export interface PlanStepOp {
  id: string; title: string; action: { kind: string; target: string }; compensation: { kind: "git" };
  role: Role; who: PlanStep["who"]; after: string[]; check: PlanStep["check"]; limits: PlanStep["limits"];
}
export interface PlanOperation { title: string; goal: string; steps: PlanStepOp[] }

/** The shape of an operation record (P7-060) for this plan; `op.create` carries it. Pure. */
export function planToOperation(plan: Plan): PlanOperation {
  const first = plan.goal.split(/\r?\n/)[0]!.trim();
  return {
    title: first.length > MAX_TITLE ? `${first.slice(0, MAX_TITLE - 1)}…` : first,
    goal: plan.goal,
    steps: plan.steps.map((s) => ({
      id: s.id, title: s.title, action: { kind: s.who.kind === "human" ? "plan.human-step" : "plan.delegate", target: s.id }, compensation: { kind: "git" },
      role: s.role, who: s.who, after: [...s.after], check: s.check, limits: s.limits,
    })),
  };
}

/** The plan again from an operation shape (for the board and for changes). Pure. */
export function operationToPlan(op: { goal?: string; title: string; steps: readonly { id: string; title: string; role?: Role; who?: PlanStep["who"]; after?: readonly string[]; check?: PlanStep["check"]; limits?: PlanStep["limits"] }[] }): Plan {
  return {
    goal: op.goal ?? op.title,
    steps: op.steps.map((s) => ({
      id: s.id, title: s.title, role: s.role ?? "other", who: s.who ?? { kind: "any" }, after: [...(s.after ?? [])],
      check: s.check ?? { kind: "human", detail: "" }, limits: s.limits ?? { minutes: DEFAULT_MINUTES, attempts: MAX_ATTEMPTS },
    })),
  };
}

/** A short list of what a change does to a plan, for the person to read before it applies. Pure. */
export function diffPlans(before: Plan, after: Plan): string[] {
  const out: string[] = [];
  if (before.goal !== after.goal) out.push("the goal changed");
  const old = new Map(before.steps.map((s) => [s.id, s]));
  const now = new Map(after.steps.map((s) => [s.id, s]));
  for (const s of before.steps) if (!now.has(s.id)) out.push(`removed ${s.id}: ${s.title}`);
  for (const s of after.steps) {
    const o = old.get(s.id);
    if (o === undefined) out.push(`added ${s.id}: ${s.title}`);
    else if (JSON.stringify(o) !== JSON.stringify(s)) out.push(`changed ${s.id}: ${s.title}`);
  }
  return out;
}
