// A question from a lead to the human (P3-003, P3-035). It runs only as the handler of the action `task.ask`,
// after the bus, the policy engine and the audit log (request-action.ts). Only the session the task was handed to
// may ask. The question becomes a human step of the task (steps.ts): the task waits, and Needs you shows the
// step card. The human's answer goes back to the lead on the channel (P3-054). The question is untrusted text.
import type { ActionEnvelope } from "./actions.ts";
import { heldBy } from "./report.ts";
import { openStep } from "./tasks.ts";

export interface AskResult { task: string; step: string }

export function askHandler(home: string, action: ActionEnvelope, now: Date): AskResult {
  const { task } = heldBy(home, action, "ask about it");
  const after = openStep(home, action.source, task.id, action.params["question"], now);
  const step = after.steps?.at(-1);
  if (step === undefined) throw new Error("the question was not saved");
  return { task: task.id, step: step.id };
}
