// The runner of an accepted plan (P7-070, P7-093, design docs/design/P7-090-zenarch-leads.md). It is tick-driven:
// a tick reads the operation, moves every running step on (receipt, check, one send-back, or a stop that asks the
// person), pauses at a budget, and starts each step whose `after` steps are all done, side by side within the
// lead cap. Everything it touches (making a task, handing it off, receipts, the checks that need the disk, the
// send-back message) is a port, so a test runs it with fake agents and the server wires the real ones
// (operation-ports.ts, which goes through requestAction: bus, policy engine, audit log; rule 14).
// Only ZenArch (automation `zenarch`) writes the step records, one at a time and in order.
import { AuditLog } from "./audit.ts";
import type { Source } from "./control.ts";
import { proposeNext } from "./compensate.ts";
import { readOperations, recordOperation } from "./operations.ts";
import type { Operation, Step } from "./operations.ts";
import { receiptText } from "./context-pack.ts";
import type { Receipt } from "./receipts.ts";
import { checksPass, runChecks } from "./review-checks.ts";

export const ZENARCH: Source = { kind: "automation", id: "zenarch" };
export const MAX_RUNNING_OPERATIONS = 10;
const MAX_GOAL = 12_000;

export type Outcome = { ok: true } | { ok: false; reason: string } | { pending: string };
export type Made = { task: string } | { failed: string };

export interface StepRequest { opId: string; step: Step; title: string; goal: string; project?: string; agent?: string; human: boolean }

export interface RunnerPorts {
  /** Lead slots free now (the lead cap minus running delegations). */
  freeSlots(): number;
  /** `who.kind: any`: the agent for this step (bestFor of P6-153), or undefined for a new session. */
  pickAgent(step: Step): string | undefined;
  /** The lead of a team, for `who.kind: team`. */
  teamLead(team: string): string | undefined;
  /** Make the task of a step (an action through requestAction). */
  createTask(r: StepRequest): Promise<Made>;
  /** Give the task to its agent (a delegation), or open the human step. */
  handoff(task: string, r: StepRequest): Promise<{ ok: true } | { failed: string }>;
  /** The receipts of a task, oldest first (work and review). */
  receipts(task: string): Receipt[];
  /** The human step of a task: still open, done, or declined with the person's note. */
  humanStep(task: string): "open" | "done" | "declined" | undefined;
  /** Does this file exist inside the plan's folder? */
  fileExists(project: string | undefined, file: string): boolean;
  testCommands(): readonly string[];
  /** Tell the lead why the step goes back (gated for an agent session by the real port). */
  sendBack(task: string, reason: string): void;
  /** Let a lead go: the step was stopped. */
  release(task: string): void;
  /** A sentence when the plan's budget is reached, else undefined. */
  budget(op: Operation): string | undefined;
  /** Write the receipt of a human step. */
  humanReceipt(task: string, step: Step, note: string): Receipt;
  raise(code: string, detail: string): void;
  now(): Date;
}

export interface TickResult { started: string[]; checking: string[]; done: string[]; sentBack: string[]; failed: string[]; waiting: string[]; paused?: string; finished?: boolean }

const busy = new Set<string>();
const empty = (): TickResult => ({ started: [], checking: [], done: [], sentBack: [], failed: [], waiting: [] });
const humanOf = (s: Step): boolean => s.who?.kind === "human";

/** The goal text of a step's task: the plan goal, the step, how it is checked and the results of the steps it needs. Pure. */
export function stepGoal(op: Pick<Operation, "title" | "goal" | "steps">, step: Step, receipts: ReadonlyMap<string, Receipt>): string {
  const before = (step.after ?? []).flatMap((id) => {
    const s = op.steps.find((x) => x.id === id);
    const r = s?.receipt === undefined ? undefined : receipts.get(s.receipt);
    return s === undefined ? [] : [`#### ${s.title} (${s.id})`, r === undefined ? "No receipt." : receiptText(r)];
  });
  const text = [
    `Part of a plan. The goal of the whole plan: ${op.goal ?? op.title}`, "",
    `Your step (${step.role ?? "other"}): ${step.title}`,
    `It is checked by: ${step.check?.kind ?? "human"}${step.check?.detail ? ` (${step.check.detail})` : ""}.`,
    `Time limit: ${step.limits?.minutes ?? 60} minutes.`,
    ...(before.length > 0 ? ["", "### Results of the steps before yours", ...before] : []),
  ].join("\n");
  return text.length > MAX_GOAL ? `${text.slice(0, MAX_GOAL - 20)}\n(cut)` : text;
}

/** The check of one step on its work receipt. Model-free: rules on ZenArch's own proof, the reviewer's receipt, or the person. */
export function checkStep(step: Step, work: Receipt, all: readonly Receipt[], project: string | undefined, ports: Pick<RunnerPorts, "fileExists" | "testCommands">): Outcome {
  const kind = step.check?.kind ?? "human";
  const detail = step.check?.detail ?? "";
  const checks = runChecks(work.proof, { ...(project === undefined ? {} : { folder: project }), testCommands: ports.testCommands() });
  if (kind === "tests") {
    const t = checks.find((c) => c.id === "test-ran")!;
    return t.result === "pass" ? { ok: true } : { ok: false, reason: t.why };
  }
  if (kind === "file") {
    const inProof = work.proof.files.some((f) => f.exists && f.path.replace(/\\/g, "/").endsWith(detail.replace(/\\/g, "/")));
    return inProof || ports.fileExists(project, detail) ? { ok: true } : { ok: false, reason: `the file ${detail} does not exist` };
  }
  if (kind === "review") {
    if (!checksPass(checks)) return { ok: false, reason: checks.filter((c) => c.result === "fail").map((c) => c.why).join("; ") };
    const verdict = all.findLast((r) => r.review?.verdict !== undefined && r.at > work.at);
    if (verdict === undefined) return { pending: "waits for the reviewer" };
    return verdict.review!.verdict === "pass" ? { ok: true } : { ok: false, reason: `the reviewer says fail: ${verdict.claim?.report ?? ""}`.trim() };
  }
  if (step.verdict === undefined) return { pending: "waits for the person" };
  return step.verdict === "pass" ? { ok: true } : { ok: false, reason: step.sentBack ?? "the person says it is not good enough" };
}

/** One tick of one operation. Safe to call as often as you like; a second call while one runs does nothing. */
export async function tick(home: string, opId: string, ports: RunnerPorts): Promise<TickResult> {
  const out = empty();
  if (busy.has(opId)) return out;
  busy.add(opId);
  try {
    const at = ports.now();
    let op = readOperations(home).operations.find((o) => o.id === opId);
    if (op === undefined || op.planned !== true) return out;
    const audit = new AuditLog(home);
    const rec = (name: string, data: Record<string, unknown>): Operation => {
      const next = recordOperation(home, ZENARCH, opId, name, data, at);
      audit.append({ actor: "zenarch", action: name, target: opId, detail: data });
      return next;
    };
    const stepOf = (id: string): Step => op!.steps.find((s) => s.id === id)!;

    if (op.state === "compensating") {
      for (const s of op.steps) if (s.state === "failed" && s.reason === "stopped" && s.task !== undefined) ports.release(s.task);
      if (!op.steps.some((s) => s.comp === "proposed")) proposeNext(home, opId);
      return out;
    }
    if (op.state === "stopped") {
      for (const s of op.steps) if (s.task !== undefined && s.state === "failed" && s.reason === "stopped") ports.release(s.task);
      return out;
    }
    if (op.state !== "accepted" && op.state !== "running") return out;

    // 1. Steps that run or wait for a check.
    for (const s of op.steps.filter((x) => x.state === "running" || x.state === "checking")) {
      const step = stepOf(s.id);
      if (step.task === undefined) continue;
      const task = step.task;
      if (humanOf(step)) {
        const h = ports.humanStep(task);
        if (h === "done") {
          const r = ports.humanReceipt(task, step, "the person did it");
          op = rec("op.step.check", { step: step.id, receipt: r.id });
          op = rec("op.step.done", { step: step.id, receipt: r.id });
          out.done.push(step.id);
        } else if (h === "declined") {
          op = rec("op.step.failed", { step: step.id, reason: "the person declined this step" });
          ports.raise("ZEN-PLAN-02", step.id);
          out.failed.push(step.id);
        }
        continue;
      }
      const all = ports.receipts(task);
      const work = all.findLast((r) => r.review === undefined);
      const minutes = step.limits?.minutes ?? 60;
      if (step.state === "running" && (work === undefined || work.id === step.receipt)) {
        if (step.started !== undefined && at.getTime() - Date.parse(step.started) > minutes * 60_000) {
          op = rec("op.step.failed", { step: step.id, reason: `no report within ${minutes} minutes` });
          ports.raise("ZEN-PLAN-02", step.id);
          out.failed.push(step.id);
        }
        continue;
      }
      if (work === undefined) continue;
      if (step.state === "running") {
        op = rec("op.step.check", { step: step.id, receipt: work.id });
        out.checking.push(step.id);
      }
      const verdict = checkStep(stepOf(step.id), work, all, op.project, ports);
      if ("pending" in verdict) continue;
      if (verdict.ok) {
        op = rec("op.step.done", { step: step.id, receipt: work.id });
        out.done.push(step.id);
      } else if ((stepOf(step.id).attempt ?? 1) < (step.limits?.attempts ?? 1)) {
        ports.sendBack(task, verdict.reason);
        op = rec("op.step.sendback", { step: step.id, reason: verdict.reason.slice(0, 200) });
        out.sentBack.push(step.id);
      } else {
        op = rec("op.step.failed", { step: step.id, reason: verdict.reason.slice(0, 200) });
        ports.raise("ZEN-PLAN-02", step.id);
        out.failed.push(step.id);
        break;
      }
    }
    if (op.state === "done") return { ...out, finished: true };
    if (op.state !== "accepted" && op.state !== "running") return { ...out, paused: op.pause?.code ?? op.state };

    // 2. The budget of the whole plan.
    const hit = ports.budget(op);
    if (hit !== undefined) {
      op = rec("op.pause", { reason: hit.slice(0, 200) });
      ports.raise("ZEN-PLAN-03", hit);
      return { ...out, paused: "ZEN-PLAN-03" };
    }

    // 3. Steps that may start: all `after` done, side by side within the lead cap.
    let free = ports.freeSlots();
    const byId = new Map(op.steps.map((s) => [s.id, s]));
    const receipts = new Map<string, Receipt>();
    for (const s of op.steps) if (s.state === "done" && s.task !== undefined) for (const r of ports.receipts(s.task)) receipts.set(r.id, r);
    for (const s of op.steps) {
      if (s.state !== "waiting" || !(s.after ?? []).every((a) => byId.get(a)?.state === "done")) continue;
      const human = humanOf(s);
      if (!human && free <= 0) {
        out.waiting.push(s.id);
        continue;
      }
      const agent = s.who?.kind === "agent" ? s.who.id : s.who?.kind === "team" ? (s.who.id === undefined ? undefined : ports.teamLead(s.who.id)) : s.who?.kind === "any" ? ports.pickAgent(s) : undefined;
      const req: StepRequest = { opId, step: s, title: s.title, goal: stepGoal(op, s, receipts), human, ...(op.project === undefined ? {} : { project: op.project }), ...(agent === undefined ? {} : { agent }) };
      const made = await ports.createTask(req);
      if ("failed" in made) {
        // Nothing started: the step has no task yet, so it is recorded as started and failed, and the person decides.
        op = rec("op.step.start", { step: s.id, ...(agent === undefined ? {} : { agent }) });
        op = rec("op.step.failed", { step: s.id, reason: made.failed.slice(0, 200) });
        ports.raise("ZEN-PLAN-02", s.id);
        out.failed.push(s.id);
        break;
      }
      op = rec("op.step.start", { step: s.id, task: made.task, ...(agent === undefined ? {} : { agent }) });
      out.started.push(s.id);
      const given = await ports.handoff(made.task, req);
      if ("failed" in given) {
        op = rec("op.step.failed", { step: s.id, reason: given.failed.slice(0, 200) });
        ports.raise("ZEN-PLAN-02", s.id);
        out.failed.push(s.id);
        break;
      }
      if (!human) free -= 1;
    }
    if (op.state === "done") out.finished = true;
    if (op.state === "paused" && op.pause !== undefined) out.paused = op.pause.code;
    return out;
  } finally {
    busy.delete(opId);
  }
}

/** Tick every planned operation that can run, at most MAX_RUNNING_OPERATIONS. */
export async function tickAll(home: string, ports: RunnerPorts): Promise<Record<string, TickResult>> {
  const ids = readOperations(home).operations.filter((o) => o.planned === true && (o.state === "accepted" || o.state === "running" || o.state === "compensating")).slice(0, MAX_RUNNING_OPERATIONS).map((o) => o.id);
  const out: Record<string, TickResult> = {};
  for (const id of ids) out[id] = await tick(home, id, ports);
  return out;
}

/** The final report of a plan, as Markdown: each step with its agent, receipt, proof counts and times. Pure. */
export function planReport(op: Operation, receipts: ReadonlyMap<string, Receipt>): string {
  const rows = op.steps.map((s) => {
    const r = s.receipt === undefined ? undefined : receipts.get(s.receipt);
    const proof = r === undefined ? "no receipt" : `${r.proof.files.length} files, ${r.proof.commands.length} commands${r.proof.diff === undefined ? "" : ", commits"}`;
    return `| ${s.id} | ${s.title} | ${s.state} | ${s.agent ?? s.who?.kind ?? ""} | ${s.receipt ?? "-"} | ${proof} | ${s.started ?? "-"} |`;
  });
  return [`# Report: ${op.title}`, "", `State: ${op.state}. Goal: ${op.goal ?? op.title}`, "", "| Step | Title | State | Agent | Receipt | Proof | Started |", "|---|---|---|---|---|---|---|", ...rows, ""].join("\n");
}
