# P7-020: review gate

Task [P7-020](../../tasks/phase-7.md), milestone M7-B. Status: design, written 15/12/2026 by the phase 7 cloud run.

## Problem
The done gate (P3-059) refuses "done" with no proof item at all. One edited file is enough to pass it, even when no test ran or a file outside the task's folder changed. Phase 7 adds a second look before "done": checks by plain rules, then a reviewer that did not do the work. ZenArch never judges with a model (intent list: no built-in models).

## Options
| Option | Verdict |
|---|---|
| A. Checks by rules always; then a session that did not do the work reviews; the human sees both verdicts | **Recommended** (board Q8, answer A) |
| B. Checks by rules only | Weaker: a rule cannot read the work. |
| C. ZenArch asks a model to judge | Refused: no model inside ZenArch. |

## Recommendation
1. **The checks** (P7-021) are a pure function of a receipt, the task's folder and the review settings: `checkReceipt(receipt, settings) -> CheckResult[]`, each `{ id, result: "pass" | "fail" | "not-recorded", why }`. Table driven, in this order:
   - `test-ran`: a proof command matches one of the test commands (default list `npm test`, `npm run test`, `node --test`, `pnpm test`, `yarn test`, `pytest`, `cargo test`, `go test`, plus the project's own list), and its last run is ok. A failed last run fails. No matching command is `fail` with "no test run recorded".
   - `diff-exists`: the proof has a commit range, or at least one edited file that still exists.
   - `paths-in-folder`: every edited file is inside the task's folder (the proof shows it relative; an absolute path or one that starts with `..` is outside). A task with no folder gives `not-recorded`.
   The hooks give no exit code; "ok" is a `PostToolUse` event and "failed" a `PostToolUseFailure` event (P3-058). [TO VERIFY] in a live session that a Bash command with a non-zero exit gives `PostToolUseFailure`; until then the docs say "ok means the tool call did not fail".
2. **Independent reviewer** (P7-022). A reviewer is a register agent marked "may lead" that holds no delegation in the task's tree (not the lead, not a lead below it, not a lead above it), or the human. ZenArch never picks one by itself: the human picks it in the review panel, or sets a default reviewer per project in Settings that ZenArch proposes. The reviewer gets a review brief by the channel: the task, the claim, the proof and the check results, quoted, with "read and judge; do not change files". It answers with the MCP tool `zenarch_review_task` `{ task, verdict: "pass" | "fail", reasons (at most 2000 characters) }`, accepted only from the assigned reviewer's session. Sending the brief is an action through the policy engine, like a hand-off.
3. **The verdict is kept in a receipt.** ZenArch writes a receipt with action `task.review`, `ran: { kind: "review", target: <reviewer id> }`, the reasons as the claim, and a new optional field `review: { checks, verdict, by }`. Receipts stay write-once: a new review is a new receipt.
4. **When "done" waits.** The gate is off until the human turns it on (control document `review.json`, `{ v: 1, on, testCommands, reviewers }`, human source only, audited `review.change`). Off: the checks still run and show, and "done" works as in phase 3. On: a non-human move to `done` of a delegated task needs proof, every check `pass` or `not-recorded`, and a reviewer receipt with `pass` newer than the last report. Otherwise the move is refused and audited (`task.done.refused`, reason `review`). The human may still close the task, as today (P3-061).
5. **Send back** (P7-023). A failed check (when the gate is on) or a `fail` verdict moves the task from `review` back to `doing` with its lead, and the reasons go to the lead by its channel. The move is recorded by ZenArch (source automation `zenarch`), audited `review.sent-back` with the check ids and the verdict, never the report text. After three send-backs of the same task, it stays in `review` and shows in Needs you.

## Entity changes
- Receipt field `review?: { checks: CheckResult[]; verdict?: "pass" | "fail"; by?: string }`.
- Control document `review.json`.
- MCP tool `zenarch_review_task` (channel mode).
- Audit actions `review.change`, `review.sent-back`, `task.done.refused` reason `review`.

## Files and contracts
| File | Change |
|---|---|
| `src/core/review-checks.ts` (new) | pure `runChecks(proof, folder, testCommands)` and the default test commands |
| `src/core/review.ts` (new) | `review.json` read and write (human only), reviewer eligibility (pure), the verdict receipt, send back |
| `src/core/receipts.ts` | the optional `review` field and its check |
| `src/core/tasks.ts` | the done gate asks `review.ts` when the gate is on |
| MCP channel tools | `zenarch_review_task` |

## Limits
- Reasons: 2000 characters, shown escaped. Test commands: at most 20, each at most 200 characters, matched as a whole word at the start of a command or after `&&`.
- Three send-backs per task, then the human decides.

## Tests
- Checks, table driven: a passing test command, a failed last run, no test, a file outside the folder, a commit range alone.
- Reviewer: the doer and any lead of the tree are refused; a review from another session is refused.
- Gate off: "done" behaves as in phase 3. Gate on: no reviewer `pass` refuses a non-human "done"; the human may still close it.
- **Milestone M7-B** (P7-025): a weak result (no test run, or a file outside the folder) is sent back to its lead.

## Board questions
- **Q8**: answered A by the standing answer of 15/12/2026.

## Split
P7-021 (checks), P7-027 (`review.json`), P7-022 (reviewer and verdict receipt), P7-028 (MCP tool), P7-023 (send back), P7-024 (UI), P7-025 (test), P7-026 (docs).
