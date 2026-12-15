// The hand-off of a task to a live lead session (P3-003, P3-032). It runs only as the handler of the action
// `task.handoff` with `to: "live"`, after the bus, the policy engine and the audit log (request-action.ts).
// Only the human picks a live session (board answer Q5). The session must be live on the channel and marked "may lead" by the human (board answer Q4), a lead slot
// must be free (lead cap), and a lead may not hand work on (one level, delegations.ts). The brief goes in as a
// channel message, the way the chat already reaches a session; a long brief is saved and pointed to.
import { mkdirSync, writeFileSync } from "node:fs";
import type { ActionEnvelope } from "./actions.ts";
import { briefFor } from "./brief.ts";
import { appendInbox, isLive, isValidSessionId, MAX_TEXT } from "./chat.ts";
import { isActiveLead, OneLevelError, startDelegation } from "./delegations.ts";
import { mayLead } from "./leads.ts";
import { leadSlots } from "./limits.ts";
import { resolveInside } from "./paths.ts";
import { editTask, moveTask, readTasks } from "./tasks.ts";
import type { Task } from "./tasks.ts";

export interface HandoffResult { task: string; via: "channel" | "launch"; session: string; brief: string }

/** The open task of an action, or a thrown plain sentence. */
export function openTask(home: string, id: string): Task {
  const task = readTasks(home).tasks.find((t) => t.id === id);
  if (task === undefined) throw new Error("no task has this id");
  if (task.archived || task.status === "done" || task.status === "cancelled") throw new Error("the task is closed");
  return task;
}

/** Save the brief of a task as `<home>/briefs/<task>.md` (owner-only); returns its path. */
export function saveBrief(home: string, task: Task): { file: string; text: string } {
  const text = briefFor(task);
  mkdirSync(resolveInside(home, "briefs"), { recursive: true, mode: 0o700 });
  const file = resolveInside(home, `briefs/${task.id}.md`);
  writeFileSync(file, text, { mode: 0o600 });
  return { file, text };
}

/** After the delegation record: the task names its lead and moves to doing. */
export function markHanded(home: string, action: ActionEnvelope, task: Task, lead: string, now: Date): void {
  editTask(home, action.source, task.id, { assignee: { kind: "lead", agent: lead } }, now);
  if (task.status !== "doing") moveTask(home, action.source, task.id, "doing", now);
}

/** Hand a task to a live session marked as lead: delegation record, brief on the channel, task to doing. */
export function handoffLive(home: string, action: ActionEnvelope, now: Date): HandoffResult {
  if (isActiveLead(home, action.source)) throw new OneLevelError();
  // A live session takes a task only when the human picks it (board answer Q5); other sources get a new session.
  if (action.source.kind !== "human") throw new Error("only the human hands a task to a live session; ask for a new session instead");
  const task = openTask(home, action.target);
  const session = String(action.params["session"]).replace(/^session:/, "");
  if (!isValidSessionId(session)) throw new Error("the session id is not valid");
  const lead = `session:${session}`;
  if (!mayLead(home, lead)) throw new Error("this session is not marked as one that may lead");
  if (!isLive(home, session)) throw new Error("this session is not live on the channel");
  if (leadSlots(home).free <= 0) throw new Error("the lead cap is reached: wait for a lead to finish, or raise the cap in Settings");
  startDelegation(home, action.source, { task: task.id, lead, via: "channel" }, now);
  const brief = saveBrief(home, task);
  appendInbox(home, session, brief.text.length <= MAX_TEXT ? brief.text : `ZenArch hands you the task ${task.id}. Read its brief in ${brief.file} and follow it.`);
  markHanded(home, action, task, lead, now);
  return { task: task.id, via: "channel", session, brief: brief.file };
}

/** The core handler of `task.handoff`. A new session needs a visible terminal, which only the server opens (P3-033). */
export function handoffHandler(home: string, action: ActionEnvelope, now: Date): HandoffResult {
  if (action.params["to"] === "live") return handoffLive(home, action, now);
  throw new Error("a new session is opened by the ZenArch server");
}
