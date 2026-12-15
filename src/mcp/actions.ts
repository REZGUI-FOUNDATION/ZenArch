// The write tools of the MCP server (P3-004, P3-042). Listed only in channel mode, where the server knows its
// own Claude Code session. Each tool only builds an action envelope with the agent source (its session id) and
// calls requestAction: the bus, the policy engine and the audit log decide; the tool never writes by itself.
import type { ActionKind } from "../core/actions.ts";
import { requestAction } from "../core/request-action.ts";
import type { Task } from "../core/tasks.ts";
import { ArgError, type ActionTool } from "./protocol.ts";

const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
const TASK = { type: "string", pattern: "^t-[0-9a-f]{8}$" };
const FIELDS = { title: { type: "string", maxLength: 200 }, goal: { type: "string" }, project: { type: "string" } };

interface Spec { name: string; title: string; description: string; kind: ActionKind; target?: string; properties: Record<string, unknown>; required: string[] }

const SPECS: Spec[] = [
  { name: "zenarch_task_create", title: "Create a task", description: "Create a task on the ZenArch board (inbox or ready).", kind: "task.create",
    properties: { ...FIELDS, status: { type: "string", enum: ["inbox", "ready"] } }, required: ["title"] },
  { name: "zenarch_task_edit", title: "Edit a task", description: "Change the title, goal or project of a task.", kind: "task.edit", target: "task",
    properties: { task: TASK, ...FIELDS }, required: ["task"] },
  { name: "zenarch_task_move", title: "Move a task", description: "Move a task to another status. A move to done needs proof ZenArch recorded.", kind: "task.move", target: "task",
    properties: { task: TASK, status: { type: "string" } }, required: ["task", "status"] },
  { name: "zenarch_report_task", title: "Report on your task", description: "Report on the task ZenArch handed to this session: a short summary, the Markdown report and the evidence (changed files, test results, a diff). Only the session the task was handed to may report; the task then waits for the human's review.", kind: "task.report", target: "task",
    properties: { task: TASK, summary: { type: "string", maxLength: 1000 }, report: { type: "string" }, evidence: { type: "array", items: { type: "string" }, maxItems: 50 } }, required: ["task", "summary"] },
  { name: "zenarch_ask_human", title: "Ask the human", description: "Ask the human one question about the task ZenArch handed to this session. The task waits; the answer comes back to you on the channel.", kind: "task.ask", target: "task",
    properties: { task: TASK, question: { type: "string", maxLength: 2000 } }, required: ["task", "question"] },
  { name: "zenarch_delegate", title: "Hand part of your task down", description: "Ask ZenArch for a child task of the task you hold, for another session marked \"may lead\" (at most three levels). The child gets its own brief, delegation and receipt.", kind: "task.delegate", target: "task",
    properties: { task: TASK, title: { type: "string", maxLength: 200 }, goal: { type: "string" }, lead: { type: "string", pattern: "^session:[A-Za-z0-9-]{1,100}$" } }, required: ["task", "title", "lead"] },
  { name: "zenarch_review_task", title: "Give your review verdict", description: "Give the verdict on a task the human asked this session to review: pass or fail, with your reasons (at most 2000 characters). Only the assigned reviewer may answer; a failed review sends the task back to its lead.", kind: "task.review", target: "task",
    properties: { task: TASK, verdict: { type: "string", enum: ["pass", "fail"] }, reasons: { type: "string", maxLength: 2000 } }, required: ["task", "verdict"] },
  { name: "zenarch_lock_take", title: "Lock a file", description: "Take the lock of one file (absolute path) for this session, so no other session edits it.", kind: "lock.take", target: "path",
    properties: { path: { type: "string" } }, required: ["path"] },
  { name: "zenarch_lock_release", title: "Release a file lock", description: "Release this session's lock of one file (absolute path).", kind: "lock.release", target: "path",
    properties: { path: { type: "string" } }, required: ["path"] },
];

function text(result: unknown): string {
  if (typeof result === "object" && result !== null && "step" in result && "task" in result) return `Asked: ${String((result as { task: string }).task)} waits for the human; the answer comes back on the channel.`;
  if (typeof result === "object" && result !== null && "sentBack" in result) {
    const r = result as unknown as { receipt: { id: string; task: string }; sentBack: string };
    return `Verdict kept in ${r.receipt.id}${r.sentBack === "sent" ? `; ${r.receipt.task} goes back to its lead` : r.sentBack === "held" ? `; ${r.receipt.task} stays in review for the human` : ""}.`;
  }
  if (typeof result === "object" && result !== null && "parent" in result && "started" in result) {
    const d = result as unknown as { task: string; lead: string; started: boolean };
    return d.started ? `Delegated: ${d.task} is with ${d.lead}.` : `Queued: ${d.task} waits ready for ${d.lead} until a lead slot frees.`;
  }
  if (typeof result === "object" && result !== null && "receipt" in result && "task" in result) return `Report saved: ${String((result as { task: string }).task)} now waits for the human's review.`;
  if (typeof result === "object" && result !== null && "id" in result && "status" in result) {
    const t = result as Task;
    return `Done: ${t.id} is ${t.status}.`;
  }
  return "Done.";
}

/** The write tools for one channel session. Every call is one requestAction with the agent source. */
export function actionTools(home: string, sessionId: string): ActionTool[] {
  const source = { kind: "agent", id: sessionId };
  return SPECS.map((s) => ({
    name: s.name,
    title: s.title,
    description: `${s.description} Goes through ZenArch's policy engine: if it is not allowed, nothing is written and the reason is returned.`,
    inputSchema: { type: "object", properties: s.properties, required: s.required, additionalProperties: false },
    annotations: WRITE,
    async run(args) {
      for (const key of Object.keys(args)) if (!(key in s.properties)) throw new ArgError(`Unknown argument: ${key}`);
      const params = { ...args };
      let target: unknown = "";
      if (s.target !== undefined) {
        target = params[s.target];
        delete params[s.target];
      }
      const out = await requestAction({ kind: s.kind, target, params, source }, { home });
      if (out.outcome === "done") return text(out.result);
      if (out.outcome === "asks") throw new Error(`not run: ZenArch's policy asks the human first (${out.rule}). Tell the board what you wanted to do.`);
      throw new Error(`${out.outcome === "failed" ? "failed" : "refused"} (${out.rule}): ${out.why}`);
    },
  }));
}
