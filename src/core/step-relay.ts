// The human's answer to a step goes back to the lead (P3-006, P3-054). When the human answers a step of a task
// that a session holds (a running delegation), ZenArch sends the answer and the note to that session as a channel
// message, the way the chat reaches a session, and audits that it did (not the note). When the last open step is
// answered the task is already back in `doing` (steps.ts), so the lead goes on. A lead that is not live gets
// nothing now; the answer stays on the task.
import { AuditLog } from "./audit.ts";
import { appendInbox, isLive, MAX_TEXT } from "./chat.ts";
import { activeDelegation } from "./delegations.ts";
import type { Task } from "./tasks.ts";

/** The channel message for one answered step. Pure. The note is quoted, line by line. */
export function stepAnswerText(task: Pick<Task, "id" | "status">, step: { id: string; state: string; note?: string }): string {
  const what = step.state === "done" ? "done" : "can't do";
  const note = step.note === undefined ? [] : ["", "Their note:", "", ...step.note.replace(/\r\n?/g, "\n").split("\n").map((l) => (l === "" ? ">" : `> ${l}`))];
  const next = task.status === "doing" ? "No step is open now: go on with the task." : `The task is ${task.status}.`;
  return [`ZenArch: the human answered step ${step.id} of task ${task.id}: ${what}.`, ...note, "", next].join("\n").slice(0, MAX_TEXT);
}

/** Send the answer of `stepId` to the live session that holds the task. Returns whether a message was sent. */
export function relayStepAnswer(home: string, task: Task, stepId: unknown, now: Date = new Date()): boolean {
  const step = task.steps?.find((s) => s.id === stepId);
  const held = activeDelegation(home, task.id);
  if (step === undefined || step.state === "open" || held === undefined) return false;
  const session = held.lead.slice("session:".length);
  if (!isLive(home, session)) return false;
  appendInbox(home, session, stepAnswerText(task, step));
  new AuditLog(home).append({ actor: "zenarch", action: "step.relay", target: task.id, detail: { step: step.id, state: step.state, session } }, { at: now });
  return true;
}
