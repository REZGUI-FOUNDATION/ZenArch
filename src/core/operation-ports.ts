// The real ports of the plan runner (P7-093). A task for a step is made, and handed off, only through
// requestAction (the person's acceptance of the plan is the yes to an ask; a deny stays a deny): the bus, the policy engine and the audit log decide, and a "no" or an
// "asks" fails the step so the person decides (rule 14). A step goes to a new session (the default of board
// answer Q5): only the human picks a live session, so a plan never does. The send-back text goes to the lead
// through the send gate for an agent session.
import { existsSync } from "node:fs";
import path from "node:path";
import type { Source } from "./control.ts";
import { appendInbox } from "./chat.ts";
import { readBudgets } from "./budget-store.ts";
import { sessionCounters } from "./budget-counters.ts";
import { overBudget } from "./budgets.ts";
import type { JournalRecord } from "./journal.ts";
import { activeDelegation, endDelegation, readDelegations } from "./delegations.ts";
import { leadSlots } from "./limits.ts";
import { ZENARCH } from "./operation-runner.ts";
import type { RunnerPorts, StepRequest } from "./operation-runner.ts";
import type { Operation } from "./operations.ts";
import { reportProblem } from "./problem-log.ts";
import { readReceipts, writeReceipt } from "./receipts.ts";
import { isOutside } from "./review-checks.ts";
import { readReview } from "./review.ts";
import { requestAction } from "./request-action.ts";
import type { ActionContext } from "./request-action.ts";
import { gateText } from "./send-gate.ts";
import { DESTINATIONS } from "./sensitivity.ts";
import { moveTask, openStep, readTasks } from "./tasks.ts";
import { readTeams } from "./teams.ts";

export interface RealPortOptions {
  /** The handlers and bus of the server (the new-session launch lives there). */
  ctx?: Omit<ActionContext, "home">;
  /** `bestFor(role, rows)` of P6-153, wired by the caller; without it `who: any` leaves the pick to the new session. */
  pickAgent?: RunnerPorts["pickAgent"];
  /**
   * The source of the actions of a step. Default: the human, because the person accepted the plan, and an ask of
   * the policy engine is answered by the human's own request (request-action.ts). Deny rules still refuse. Every
   * step is audited by the runner with the operation id, so the line says which plan the "yes" came from.
   */
  actionSource?: Source;
  /** The journal records for the budget; without them no budget is checked here. */
  records?: () => readonly JournalRecord[];
}

const oneLine = (s: string, max: number): string => s.replace(/\s+/g, " ").trim().slice(0, max);

export function realPorts(home: string, o: RealPortOptions = {}): RunnerPorts {
  const ctx = (now: Date): ActionContext => ({ ...o.ctx, home, now });
  const now = (): Date => new Date();
  const source: Source = o.actionSource ?? { kind: "human" };
  return {
    freeSlots: () => leadSlots(home).free,
    // TODO P6-153: wire `bestFor(role, rows)` here once the reliability score is on this branch; it is passed in by the caller until then.
    pickAgent: (step) => o.pickAgent?.(step),
    teamLead: (team) => readTeams(home)[team]?.lead,
    async createTask(r: StepRequest) {
      const params = { title: oneLine(r.title, 200), goal: r.goal, status: "ready", ...(r.project === undefined ? {} : { project: r.project }), ...(r.human ? { assignee: { kind: "human" } } : {}) };
      const out = await requestAction({ kind: "task.create", target: "", params, source }, ctx(now()));
      return out.outcome === "done" ? { task: (out.result as { id: string }).id } : { failed: out.why };
    },
    async handoff(task, r) {
      if (r.human) {
        try {
          openStep(home, source, task, `${r.title}\n${r.step.check?.detail ?? ""}`.trim(), now());
          return { ok: true };
        } catch (e) {
          return { failed: e instanceof Error ? e.message.slice(0, 200) : "the step could not be opened" };
        }
      }
      const out = await requestAction({ kind: "task.handoff", target: task, params: { to: "new" }, source }, ctx(now()));
      return out.outcome === "done" ? { ok: true } : { failed: out.outcome === "asks" ? `waits for your yes: ${out.why}` : out.why };
    },
    receipts: (task) => readReceipts(home).receipts.filter((r) => r.task === task),
    humanStep(task) {
      const steps = readTasks(home).tasks.find((t) => t.id === task)?.steps;
      if (steps === undefined || steps.length === 0) return undefined;
      return steps.some((s) => s.state === "open") ? "open" : steps.some((s) => s.state === "declined") ? "declined" : "done";
    },
    fileExists: (project, file) => project !== undefined && file !== "" && !isOutside(file) && existsSync(path.join(project, file)),
    testCommands: () => readReview(home).testCommands,
    sendBack(task, reason) {
      const lead = activeDelegation(home, task)?.lead;
      if (lead === undefined) return;
      const gated = gateText(`ZenArch sends the task ${task} back to you. The check of this plan step failed: ${reason}\nFix it and report again.`, "chat", DESTINATIONS["agent-session"]!);
      appendInbox(home, lead.replace(/^session:/, ""), gated.text.slice(0, 2000));
      if (readTasks(home).tasks.find((t) => t.id === task)?.status === "review") moveTask(home, ZENARCH, task, "doing", now());
    },
    release(task) {
      if (activeDelegation(home, task) !== undefined) endDelegation(home, ZENARCH, task, "cancel", now());
    },
    budget(op: Operation) {
      if (o.records === undefined) return undefined;
      try {
        const tasks = new Set(op.steps.flatMap((s) => (s.task === undefined ? [] : [s.task])));
        const leads = new Set(readDelegations(home).filter((d) => tasks.has(d.task)).map((d) => d.lead.replace(/^session:/, "")));
        const counters = [...sessionCounters(o.records(), now())].filter(([id]) => leads.has(id)).map(([, c]) => c);
        const values = { "tool-calls": counters.reduce((n, c) => n + (c.values["tool-calls"] ?? 0), 0), minutes: Math.max(0, ...counters.map((c) => c.values.minutes ?? 0)) };
        const rules = readBudgets(home).filter((r) => r.action === "stop" && r.agent === undefined && r.project === undefined);
        const hit = overBudget(rules, { values }).stop[0];
        return hit === undefined ? undefined : `${hit.rule.metric} ${hit.value} of ${hit.rule.limit}`;
      } catch {
        return "the budget settings could not be read, so the plan waits";
      }
    },
    humanReceipt: (task, step, note) => writeReceipt(home, { task, action: "plan.human-step", askedBy: { kind: "human" }, ran: { kind: "human", target: step.id }, proof: { files: [], commands: [] }, effect: note, undo: "none" }, now()),
    raise: (code, detail) => void reportProblem(code, { detail }),
    now,
  };
}
