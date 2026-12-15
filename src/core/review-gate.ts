// The done gate with the review gate on (P7-020 point 4, P7-029). Off (the default): nothing changes. On: a
// non-human move to `done` of a delegated task needs the work's last receipt, no failed check on it, and a
// reviewer `pass` receipt newer than that work. The human may still close the task, as in phase 3 (P3-061).
import { readDelegations } from "./delegations.ts";
import { readReceipts } from "./receipts.ts";
import { checksPass, runChecks } from "./review-checks.ts";
import { readReview } from "./review.ts";

/** Why the review gate holds this task back from done, or undefined when it may close. */
export function reviewGateRefusal(home: string, task: { id: string; project?: string }): string | undefined {
  const settings = readReview(home);
  if (!settings.on || !readDelegations(home).some((d) => d.task === task.id)) return undefined;
  const receipts = readReceipts(home).receipts.filter((r) => r.task === task.id);
  const work = receipts.findLast((r) => r.review === undefined);
  if (work === undefined) return "no work receipt to review";
  const checks = runChecks(work.proof, { ...(task.project === undefined ? {} : { folder: task.project }), testCommands: settings.testCommands });
  if (!checksPass(checks)) return `a check failed: ${checks.filter((c) => c.result === "fail").map((c) => c.id).join(", ")}`;
  if (!receipts.some((r) => r.review?.verdict === "pass" && r.at > work.at)) return "no reviewer pass since the last report";
  return undefined;
}
