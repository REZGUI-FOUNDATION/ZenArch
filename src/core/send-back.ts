// Send back (P7-020, P7-023): a failed review returns the task to its lead. A `fail` verdict, or a failed
// check while the review gate is on, moves the task from `review` back to `doing`, and the reasons go to the
// lead by its channel, through the send gate. ZenArch records the move (source automation `zenarch`) and
// audits `review.sent-back` with the check ids and the verdict, never the reasons. After MAX_SEND_BACKS of the
// same task it stays in `review` for the human (`review.sent-back.held`).
import { AuditLog } from "./audit.ts";
import { appendInbox, MAX_TEXT } from "./chat.ts";
import { appendRecord, readRecords } from "./control.ts";
import type { Source } from "./control.ts";
import { activeDelegation } from "./delegations.ts";
import type { Receipt } from "./receipts.ts";
import { recordVerdict, REVIEW_LOG } from "./review-step.ts";
import { readReview } from "./review.ts";
import { auditHeld, gateText } from "./send-gate.ts";
import { DESTINATIONS } from "./sensitivity.ts";
import { moveTask, readTasks } from "./tasks.ts";

export const MAX_SEND_BACKS = 3;
const ZENARCH: Source = { kind: "automation", id: "zenarch" };
export type SendBack = "sent" | "held" | "none";

/** What fails in a review receipt: the failed check ids (only while the gate is on) and "verdict". Pure. */
export function failures(receipt: Pick<Receipt, "review">, gateOn: boolean): string[] {
  const r = receipt.review;
  if (r === undefined) return [];
  const out = gateOn ? r.checks.filter((c) => c.result === "fail").map((c) => c.id as string) : [];
  return r.verdict === "fail" ? [...out, "verdict"] : out;
}

/** The message to the lead: the failures and the reviewer's reasons, gated for an agent session. Pure. */
export function sendBackText(task: string, receipt: Receipt, failed: readonly string[]): { text: string; held?: ReturnType<typeof gateText>["held"] } {
  const why = (receipt.review?.checks ?? []).filter((c) => failed.includes(c.id)).map((c) => `- ${c.id}: ${c.why}`);
  const reasons = gateText(receipt.claim?.report ?? "", "chat", DESTINATIONS["agent-session"]!);
  const text = [`ZenArch sends the task ${task} back to you after its review.`, ...why, ...(failed.includes("verdict") ? [`The reviewer says fail:`, reasons.text] : [])].join("\n");
  return { text: text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT - 20)}\n(cut)`, ...(reasons.held === undefined ? {} : { held: reasons.held }) };
}

/** Send the task back to its lead after this review receipt, when it failed. Returns what happened. */
export function sendBack(home: string, receipt: Receipt, now: Date = new Date()): SendBack {
  const id = receipt.task;
  const task = id === undefined ? undefined : readTasks(home).tasks.find((t) => t.id === id);
  const lead = id === undefined ? undefined : activeDelegation(home, id)?.lead;
  const failed = failures(receipt, readReview(home).on);
  if (task === undefined || task.status !== "review" || lead === undefined || failed.length === 0) return "none";
  const audit = new AuditLog(home);
  const count = readRecords(home, REVIEW_LOG).records.filter((r) => r.id === task.id && r.op === "review.sent-back" && r.source.id === ZENARCH.id).length;
  if (count >= MAX_SEND_BACKS) {
    audit.append({ actor: "zenarch", action: "review.sent-back.held", target: task.id, detail: { failed, count } }, { at: now });
    return "held";
  }
  moveTask(home, ZENARCH, task.id, "doing", now);
  appendRecord(home, REVIEW_LOG, { source: ZENARCH, op: "review.sent-back", id: task.id, data: { receipt: receipt.id, failed } }, now);
  const message = sendBackText(task.id, receipt, failed);
  if (message.held !== undefined) auditHeld(home, DESTINATIONS["agent-session"]!, message.held, { task: task.id });
  appendInbox(home, lead.replace(/^session:/, ""), message.text);
  audit.append({ actor: "zenarch", action: "review.sent-back", target: task.id, detail: { failed, verdict: receipt.review?.verdict ?? null, count: count + 1 } }, { at: now });
  return "sent";
}

/** The verdict of the assigned reviewer (review-step.ts), then the send back when the review failed. */
export function reviewTask(home: string, source: Source, input: { task: string; verdict: unknown; reasons: unknown }, now: Date = new Date()): { receipt: Receipt; sentBack: SendBack } {
  const receipt = recordVerdict(home, source, input, now);
  return { receipt, sentBack: sendBack(home, receipt, now) };
}
