// The plan board in the page (P7-095): the plans the server sent, checked; the stages of the board; the arrows between
// cards; the ndjson of POST /api/plan; the small edits (move a card to another stage, add a step) as pure functions on
// the plan's steps. The routes are in docs/plans.md. No DOM here: the component measures, this file only computes.
import { errorText } from "./why.ts";

export const ROLES = ["research", "design", "build", "test", "review", "write", "human", "other"] as const;
export const CHECKS = ["tests", "file", "review", "human"] as const;
export const WHO_KINDS = ["agent", "team", "human", "any"] as const;
export type Role = (typeof ROLES)[number];
export type CheckKind = (typeof CHECKS)[number];
export const MAX_STEPS = 20;

export const PLAN_STATES = ["proposed", "accepted", "running", "paused", "compensating", "done", "compensated", "stopped"] as const;
export type PlanState = (typeof PLAN_STATES)[number];
export const STEP_STATES = ["waiting", "running", "checking", "done", "failed"] as const;
export type StepState = (typeof STEP_STATES)[number];

/** A step as the person edits it: what `POST /api/plan/change` takes. */
export interface PlanStep {
  id: string;
  title: string;
  role: Role;
  who: { kind: (typeof WHO_KINDS)[number]; id?: string };
  after: string[];
  check: { kind: CheckKind; detail: string };
  limits: { minutes: number; attempts: number };
}
export interface PlanDoc { goal: string; steps: PlanStep[] }

/** A step of the plan view: the plan step and where it stands. */
export interface StepView extends PlanStep {
  state: StepState;
  attempt?: number;
  agent?: string;
  sentBack?: string;
  reason?: string;
  verdict?: "pass" | "fail";
}
export interface PlanView {
  id: string;
  title: string;
  goal: string;
  state: PlanState;
  pause?: { code: "ZEN-PLAN-02" | "ZEN-PLAN-03"; step?: string; reason: string };
  report?: string;
  steps: StepView[];
}

export const PLANS_EVENT = "zenarch:plans";

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const text = (v: unknown, max = 600): string | undefined => (typeof v === "string" ? v.slice(0, max) : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => list.find((x) => x === v);

/** One step of a plan or a plan view, or undefined when it is not sound. Defaults fill what the server leaves out. */
export function parseStep(v: unknown): StepView | undefined {
  const o = obj(v);
  const id = text(o?.["id"], 40);
  const title = text(o?.["title"], 400);
  const role = oneOf(o?.["role"], ROLES);
  const check = obj(o?.["check"]);
  const checkKind = oneOf(check?.["kind"], CHECKS);
  if (o === undefined || id === undefined || title === undefined || role === undefined || checkKind === undefined) return undefined;
  const who = obj(o["who"]);
  const whoKind = oneOf(who?.["kind"], WHO_KINDS) ?? "any";
  const whoId = text(who?.["id"], 100);
  const limits = obj(o["limits"]);
  const after = Array.isArray(o["after"]) ? o["after"].filter((a): a is string => typeof a === "string") : [];
  const state = oneOf(o["state"], STEP_STATES) ?? "waiting";
  const verdict = oneOf(o["verdict"], ["pass", "fail"] as const);
  return {
    id, title, role, after, state,
    who: { kind: whoKind, ...(whoId === undefined ? {} : { id: whoId }) },
    check: { kind: checkKind, detail: text(check?.["detail"], 500) ?? "" },
    limits: { minutes: typeof limits?.["minutes"] === "number" ? limits["minutes"] : 60, attempts: typeof limits?.["attempts"] === "number" ? limits["attempts"] : 2 },
    ...(typeof o["attempt"] === "number" ? { attempt: o["attempt"] } : {}),
    ...(text(o["agent"], 100) === undefined ? {} : { agent: text(o["agent"], 100) as string }),
    ...(text(o["sentBack"]) === undefined ? {} : { sentBack: text(o["sentBack"]) as string }),
    ...(text(o["reason"]) === undefined ? {} : { reason: text(o["reason"]) as string }),
    ...(verdict === undefined ? {} : { verdict }),
  };
}

export function parsePlanView(v: unknown): PlanView | undefined {
  const o = obj(v);
  const id = text(o?.["id"], 40);
  const state = oneOf(o?.["state"], PLAN_STATES);
  if (o === undefined || id === undefined || state === undefined || !Array.isArray(o["steps"])) return undefined;
  const pause = obj(o["pause"]);
  const code = oneOf(pause?.["code"], ["ZEN-PLAN-02", "ZEN-PLAN-03"] as const);
  const step = text(pause?.["step"], 40);
  return {
    id, state, goal: text(o["goal"], 2000) ?? "", title: text(o["title"], 300) ?? "",
    steps: o["steps"].map(parseStep).filter((s): s is StepView => s !== undefined),
    ...(code === undefined ? {} : { pause: { code, ...(step === undefined ? {} : { step }), reason: text(pause?.["reason"]) ?? "" } }),
    ...(text(o["report"], 20000) === undefined ? {} : { report: text(o["report"], 20000) as string }),
  };
}

/** The plans of GET /api/plans or of the `plan` event: `{ plans: [...] }`, newest first. Broken ones are dropped. */
export function parsePlans(v: unknown): PlanView[] {
  const list = obj(v)?.["plans"];
  return Array.isArray(list) ? list.map(parsePlanView).filter((p): p is PlanView => p !== undefined) : [];
}
export function parsePlansText(s: string): PlanView[] | undefined {
  try {
    return parsePlans(JSON.parse(s));
  } catch {
    // silent: a broken event is skipped; the next one or the next read replaces it
    return undefined;
  }
}

/** The columns of the board: a step sits one column right of the last step it needs. Unknown `after` ids are ignored. Pure. */
export function stagesOf(steps: readonly { id: string; after: readonly string[] }[]): string[][] {
  const depth = new Map<string, number>();
  const ids = new Set(steps.map((s) => s.id));
  const of = (id: string, trail: readonly string[]): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const s = steps.find((x) => x.id === id);
    const d = s === undefined || trail.includes(id) ? 0 : 1 + Math.max(-1, ...s.after.filter((a) => ids.has(a)).map((a) => of(a, [...trail, id])));
    depth.set(id, d);
    return d;
  };
  const out: string[][] = [];
  for (const s of steps) (out[of(s.id, [])] ??= []).push(s.id);
  return out.map((c) => c ?? []);
}

/** What a card says about itself: the step's state, with "sent back" and "stopped" told apart. Pure. */
export type Status = StepState | "sentBack" | "stopped";
export function statusOf(s: StepView): Status {
  if (s.state === "failed" && s.reason === "stopped") return "stopped";
  if (s.state === "running" && ((s.attempt ?? 1) >= 2 || s.sentBack !== undefined)) return "sentBack";
  return s.state;
}

export const ended = (state: PlanState): boolean => state === "done" || state === "compensated" || state === "stopped";
/** Only a step that has not started can be moved or changed, and only while the plan is not over. */
export const editable = (plan: PlanView, s: StepView): boolean => !ended(plan.state) && s.state === "waiting";
export const canAccept = (plan: PlanView): boolean => plan.state === "proposed";
export const canStop = (plan: PlanView): boolean => !ended(plan.state) && plan.state !== "compensating";
/** The steps whose human check waits for the person's verdict. */
export const verdictSteps = (plan: PlanView): StepView[] => (ended(plan.state) ? [] : plan.steps.filter((s) => s.check.kind === "human" && s.state === "checking"));
/** How many steps are done, for the list. */
export const doneCount = (plan: PlanView): number => plan.steps.filter((s) => s.state === "done").length;

/** The plan the server takes in a change: the steps without what is only runtime. */
export const toDoc = (plan: { goal: string; steps: readonly PlanStep[] }): PlanDoc => ({
  goal: plan.goal,
  steps: plan.steps.map((s) => ({ id: s.id, title: s.title, role: s.role, who: s.who, after: [...s.after], check: s.check, limits: s.limits })),
});

/** Steps in the order the server needs: dependencies first (by column, then as they were). Pure. */
function ordered<T extends { id: string; after: readonly string[] }>(steps: readonly T[]): T[] {
  const stage = new Map<string, number>();
  stagesOf(steps).forEach((col, i) => col.forEach((id) => stage.set(id, i)));
  return steps.map((s, i) => ({ s, i })).sort((a, b) => (stage.get(a.s.id) ?? 0) - (stage.get(b.s.id) ?? 0) || a.i - b.i).map((x) => x.s);
}

const dependents = (steps: readonly PlanStep[], id: string): Set<string> => {
  const out = new Set<string>();
  for (let grew = true; grew;) {
    grew = false;
    for (const s of steps) if (!out.has(s.id) && s.id !== id && s.after.some((a) => a === id || out.has(a))) { out.add(s.id); grew = true; }
  }
  return out;
};

/**
 * Move a card to a stage: its `after` becomes the cards of the stage before (never itself or a card that waits for it,
 * which would be a loop). Stage 0 means no `after`; a stage past the last one starts a new column. Returns the steps in
 * the order the server needs, or undefined when nothing changes. Only `after` changes. Pure.
 */
export function moveToStage<T extends PlanStep>(steps: readonly T[], id: string, stage: number): T[] | undefined {
  const cols = stagesOf(steps);
  const me = steps.find((s) => s.id === id);
  if (me === undefined || stage < 0) return undefined;
  const to = Math.min(stage, cols.length);
  const skip = dependents(steps, id);
  const after = to === 0 ? [] : (cols[to - 1] ?? []).filter((x) => x !== id && !skip.has(x));
  if (to > 0 && after.length === 0) return undefined;
  if (after.length === me.after.length && after.every((a) => me.after.includes(a))) return undefined;
  return ordered(steps.map((s) => (s.id === id ? { ...s, after } : s)));
}

/** Which stage a card sits in, or -1. */
export const stageIndex = (steps: readonly PlanStep[], id: string): number => stagesOf(steps).findIndex((c) => c.includes(id));

export interface Draft { title: string; role: Role; check: CheckKind }
/** A new id that is free: s1, s2, ... Pure. */
export function freeId(steps: readonly { id: string }[]): string {
  for (let n = steps.length + 1; ; n++) if (!steps.some((s) => s.id === `s${n}`)) return `s${n}`;
}
/** Add a step at the end: it waits for the last column. Undefined when the plan is full or the title is empty. Pure. */
export function addStep<T extends PlanStep>(steps: readonly T[], draft: Draft): (T | PlanStep)[] | undefined {
  const title = draft.title.trim().replace(/\s+/g, " ").slice(0, 200);
  if (title === "" || steps.length >= MAX_STEPS) return undefined;
  const last = stagesOf(steps).at(-1) ?? [];
  const added: PlanStep = { id: freeId(steps), title, role: draft.role, who: { kind: draft.role === "human" ? "human" : "any" }, after: last, check: { kind: draft.check, detail: title }, limits: { minutes: 60, attempts: 2 } };
  return [...steps, added];
}

// ---- arrows ----

export interface Box { x: number; y: number; w: number; h: number }
/** The curve from the side of a card where its dependent starts to the near side of the dependent. rtl flips the sides. Pure. */
export function arrowPath(from: Box, to: Box, rtl: boolean): string {
  const sx = rtl ? from.x : from.x + from.w;
  const ex = rtl ? to.x + to.w : to.x;
  const sy = from.y + from.h / 2;
  const ey = to.y + to.h / 2;
  const dir = rtl ? -1 : 1;
  const k = Math.max(24, Math.abs(ex - sx) / 2) * dir;
  const r = (n: number): number => Math.round(n * 10) / 10;
  return `M${r(sx)} ${r(sy)}C${r(sx + k)} ${r(sy)} ${r(ex - k)} ${r(ey)} ${r(ex)} ${r(ey)}`;
}
export interface Arrow { from: string; to: string; d: string }
/** Every `after` as an arrow, for the cards that were measured. Pure. */
export function arrows(steps: readonly PlanStep[], boxes: ReadonlyMap<string, Box>, rtl: boolean): Arrow[] {
  const out: Arrow[] = [];
  for (const s of steps) for (const a of s.after) {
    const f = boxes.get(a);
    const t = boxes.get(s.id);
    if (f !== undefined && t !== undefined) out.push({ from: a, to: s.id, d: arrowPath(f, t, rtl) });
  }
  return out;
}

// ---- the stream of POST /api/plan ----

export type PlanLine =
  | { kind: "asking" }
  | { kind: "plan"; planId: string; doc: PlanDoc; stages: string[][]; mode: "normal" | "godmode"; accepted: boolean }
  | { kind: "error"; error: string; code?: string; connect: boolean };

/** One line of the ndjson, or undefined when it is not one of the three. */
export function parseLine(line: string): PlanLine | undefined {
  let v: unknown;
  try {
    v = JSON.parse(line);
  } catch {
    // silent: a line that is not JSON is skipped; a stream with no usable line ends as "no answer"
    return undefined;
  }
  const o = obj(v);
  if (o === undefined) return undefined;
  if (o["step"] === "asking") return { kind: "asking" };
  if (typeof o["error"] === "string") return { kind: "error", error: o["error"].slice(0, 300), connect: o["connect"] === true, ...(typeof o["code"] === "string" ? { code: o["code"].slice(0, 40) } : {}) };
  const plan = obj(o["plan"]);
  const steps = Array.isArray(plan?.["steps"]) ? plan["steps"].map(parseStep).filter((s): s is StepView => s !== undefined) : [];
  if (plan === undefined || typeof o["planId"] !== "string" || typeof plan["goal"] !== "string" || steps.length === 0) return undefined;
  const stages = Array.isArray(o["stages"]) ? o["stages"].map((c) => (Array.isArray(c) ? c.filter((x): x is string => typeof x === "string") : [])) : stagesOf(steps);
  return { kind: "plan", planId: o["planId"], doc: toDoc({ goal: plan["goal"], steps }), stages, mode: o["mode"] === "godmode" ? "godmode" : "normal", accepted: o["accepted"] === true };
}

/** Lines that came whole out of a buffer, and what is left of the last one. Pure. */
export function lines(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split("\n");
  const rest = parts.pop() ?? "";
  return { lines: parts.filter((l) => l.trim() !== ""), rest };
}

/** The error codes this page has a sentence for (the keys `plan.err.<code>`). */
export const KNOWN_CODES = ["ZEN-PLAN-01", "no-model", "held", "recipe"] as const;
export const knownCode = (code: string | undefined): (typeof KNOWN_CODES)[number] | undefined => KNOWN_CODES.find((c) => c === code);

// ---- the calls ----

export interface Recipe { id: string; name: string; builtin?: boolean }
export async function fetchRecipes(doFetch: typeof fetch = fetch): Promise<Recipe[]> {
  try {
    const res = await doFetch("/api/plan/recipes", { cache: "no-store", credentials: "same-origin" });
    const list = res.ok ? obj(await res.json())?.["recipes"] : undefined;
    return Array.isArray(list) ? list.map(obj).filter((r): r is Record<string, unknown> => r !== undefined && typeof r["id"] === "string" && typeof r["name"] === "string").map((r) => ({ id: r["id"] as string, name: (r["name"] as string).slice(0, 80), ...(r["builtin"] === true ? { builtin: true } : {}) })) : [];
  } catch {
    // silent: the chips are a help; without them the goal box still works
    return [];
  }
}

export async function fetchPlans(doFetch: typeof fetch = fetch): Promise<PlanView[] | undefined> {
  try {
    const res = await doFetch("/api/plans", { cache: "no-store", credentials: "same-origin" });
    return res.ok ? parsePlans(await res.json()) : undefined;
  } catch {
    // silent: the list stays as it was; the stream sends the next one
    return undefined;
  }
}

export type Wrote = { ok: true; plan?: PlanView } | { ok: false; status: number; why?: string; needsConfirm?: { changes: string[] } };

/** POST one of accept, change, stop, answer. A 409 with `needsConfirm` carries the changes to show. Never throws. */
export async function writePlan(path: "accept" | "change" | "stop" | "answer", body: Record<string, unknown>, doFetch: typeof fetch = fetch): Promise<Wrote> {
  try {
    const res = await doFetch(`/api/plan/${path}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const raw = await res.text();
    if (res.ok) {
      const plan = parsePlanView(obj(JSON.parse(raw))?.["plan"]);
      return { ok: true, ...(plan === undefined ? {} : { plan }) };
    }
    let needs: string[] | undefined;
    try {
      const o = obj(JSON.parse(raw));
      if (res.status === 409 && o?.["needsConfirm"] === true) needs = Array.isArray(o["changes"]) ? o["changes"].filter((c): c is string => typeof c === "string").slice(0, 40) : [];
    } catch {
      // silent: an answer that is not JSON has no changes to show
    }
    const why = errorText(raw);
    return { ok: false, status: res.status, ...(why === undefined ? {} : { why }), ...(needs === undefined ? {} : { needsConfirm: { changes: needs } }) };
  } catch {
    // silent: no answer is shown as "the server did not answer"
    return { ok: false, status: 0 };
  }
}

/** POST /api/plan and give every line to `onLine`. Resolves false when the server could not be asked. Never throws. */
export async function askPlan(body: { goal: string; recipe?: string; godmode?: boolean }, onLine: (l: PlanLine) => void, signal: AbortSignal, doFetch: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await doFetch("/api/plan", { method: "POST", credentials: "same-origin", signal, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok || res.body === null) {
      const why = errorText(await res.text());
      onLine({ kind: "error", error: why ?? `HTTP ${res.status}`, connect: false });
      return true;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      const got = lines(buffer + (done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true })));
      buffer = got.rest;
      for (const l of got.lines) {
        const e = parseLine(l);
        if (e !== undefined) onLine(e);
      }
      if (done) return true;
    }
  } catch {
    // silent: a stopped or broken request ends the asking; the caller shows "no answer" unless it was stopped on purpose
    return false;
  }
}
