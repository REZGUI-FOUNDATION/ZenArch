// The compensation of one step of a linked operation (P7-060, P7-067), and the next one to propose. A git
// compensation is built from the step's checkpoint and its receipt, like the undo line (P3-060); a given
// action is kept as given; "none" says what cannot be undone. Nothing here runs anything: P7-063 proposes
// each one as an action card, and only the human's answer lets it run (board Q10). Pure.
import type { Operation, Step } from "./operations.ts";
import type { Receipt } from "./receipts.ts";
import { effectLine, undoLine } from "./undo.ts";

export type Planned = { kind: "git"; line: string } | { kind: "action"; action: { kind: string; target: string } } | { kind: "none"; effect: string };

/** What undoing this done step would do. A git step with nothing to revert or restore is "none". */
export function compensationFor(step: Step, receipt?: Receipt): Planned {
  const c = step.compensation;
  if (c.kind === "action") return { kind: "action", action: c.action };
  if (c.kind === "none") return { kind: "none", effect: c.effect };
  if (receipt === undefined) return { kind: "none", effect: "no receipt for this step" };
  const proof = receipt.proof;
  if (step.head !== undefined && proof.diff !== undefined) return { kind: "git", line: `git revert --no-edit ${step.head}..${proof.diff.to}` };
  const line = undoLine(proof);
  return line === "none" ? { kind: "none", effect: effectLine(proof) } : { kind: "git", line };
}

/**
 * The step whose compensation comes next: after a failure, the last done step that has no answer yet,
 * and only when no proposal is waiting. Undefined when there is nothing to propose.
 */
export function nextCompensation(op: Operation): Step | undefined {
  if (op.state !== "compensating" || op.steps.some((s) => s.comp === "proposed")) return undefined;
  return [...op.steps].reverse().find((s) => s.state === "done" && s.comp === undefined);
}
