// Compensations after a failed step (P7-060, P7-063, board Q10 answer A): ZenArch proposes the compensation
// of the last done step as a card and waits; it never runs one by itself. The human answers:
// - approve: an action compensation runs through requestAction (the bus, the policy engine at its own risk
//   level, the audit log) and leaves a receipt; a refused or failed run keeps the card open;
// - handled: the human did it outside ZenArch. A git compensation is a line to copy, like the undo line
//   (P3-060): ZenArch runs no shell line (board question Q27). A "none" compensation can only be handled;
// - decline: nothing is done for this step.
// Each answer is audited (`op.compensate.answer`), then the step before is proposed, down to the first.
import { AuditLog } from "./audit.ts";
import { appendRecord } from "./control.ts";
import type { Source } from "./control.ts";
import { compensationFor, nextCompensation } from "./compensation.ts";
import type { Planned } from "./compensation.ts";
import { OPERATION_LOG, readOperations } from "./operations.ts";
import type { Operation } from "./operations.ts";
import { readReceipts, writeReceipt } from "./receipts.ts";
import { requestAction } from "./request-action.ts";
import type { ActionContext } from "./request-action.ts";

const ZENARCH: Source = { kind: "automation", id: "zenarch" };
export type CompensationAnswer = "approve" | "handled" | "decline";

function operation(home: string, id: string): Operation {
  const op = readOperations(home).operations.find((o) => o.id === id);
  if (op === undefined) throw new Error("no such operation");
  return op;
}

/** Propose the next compensation of an operation, if one is due; returns what it would do. Audited. */
export function proposeNext(home: string, id: string, now: Date = new Date()): { step: string; planned: Planned } | undefined {
  const op = operation(home, id);
  const step = nextCompensation(op);
  if (step === undefined) return undefined;
  const receipt = step.receipt === undefined ? undefined : readReceipts(home).receipts.find((r) => r.id === step.receipt);
  const planned = compensationFor(step, receipt);
  appendRecord(home, OPERATION_LOG, { source: ZENARCH, op: "op.compensate.propose", id, data: { step: step.id } }, now);
  new AuditLog(home).append({ actor: "zenarch", action: "op.compensate.propose", target: id, detail: { step: step.id, kind: planned.kind } }, { at: now });
  return { step: step.id, planned };
}

/** The human's answer to the open card of an operation. Returns the operation after it. */
export async function answerCompensation(home: string, source: Source, id: string, answer: CompensationAnswer, ctx: Omit<ActionContext, "home"> = {}): Promise<Operation> {
  if (source.kind !== "human") throw new Error("only the human answers a compensation");
  const now = ctx.now ?? new Date();
  const step = operation(home, id).steps.find((s) => s.comp === "proposed");
  if (step === undefined) throw new Error("no compensation waits for an answer");
  const c = step.compensation;
  if (answer === "approve" && c.kind !== "action") throw new Error(c.kind === "git" ? "ZenArch runs no shell line: run it, then mark it handled" : "this step cannot be undone: mark it handled");
  if (answer === "handled" && c.kind === "action") throw new Error("approve or decline an action");
  const audit = (detail: Record<string, unknown>) => new AuditLog(home).append({ actor: "board", action: "op.compensate.answer", target: id, detail: { step: step.id, answer, ...detail } }, { at: now });
  if (c.kind === "action" && answer === "approve") {
    const out = await requestAction({ kind: c.action.kind, target: c.action.target, params: {}, source }, { ...ctx, home, now });
    if (out.outcome !== "done") {
      audit({ outcome: out.outcome });
      throw new Error(`the compensation did not run: ${out.why}`);
    }
    const receipt = writeReceipt(home, { action: "op.compensate", askedBy: source, ran: { kind: c.action.kind, target: c.action.target }, proof: { files: [], commands: [] }, effect: `compensation of ${step.id} ran`, undo: "none" }, now);
    appendRecord(home, OPERATION_LOG, { source: ZENARCH, op: "op.compensate.done", id, data: { step: step.id, receipt: receipt.id } }, now);
    audit({ outcome: "done", receipt: receipt.id });
  } else {
    appendRecord(home, OPERATION_LOG, { source: ZENARCH, op: "op.compensate.declined", id, data: { step: step.id, ...(answer === "handled" ? { handled: true } : {}) } }, now);
    audit({});
  }
  proposeNext(home, id, now);
  return operation(home, id);
}
