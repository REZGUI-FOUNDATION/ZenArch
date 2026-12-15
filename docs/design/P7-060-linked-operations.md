# P7-060: linked operations

Task [P7-060](../../tasks/phase-7.md), milestone M7-D. Status: design, written 15/12/2026 by the phase 7 cloud run.

## Problem
Some work is several actions that belong together: edit a project, push it, then post a note. When step 3 fails, steps 1 and 2 may need undoing. Today each receipt shows its own undo line and ZenArch runs none of them (P3-060). A linked operation keeps the steps, a checkpoint before each, and a compensation per step.

## Options
| Option | Verdict |
|---|---|
| A. Never run a compensation by itself: after a failed step, each compensation is proposed as an action card at its own risk level, in reverse order | **Recommended** (board Q10, answer A) |
| B. Run L0 and L1 compensations by themselves | Refused for now: the same rule as the undo line. |
| C. Only show the compensations | Too weak for the milestone "a failed step is undone". |

## Recommendation
1. **Operation record** (P7-062): control log `operations.jsonl`, pure fold. Ops:
   - `op.create` `{ title, steps: [{ id, title, action, compensation }] }` from the human, or from a lead as a proposal the human accepts (`op.accept`);
   - `op.step.start` `{ step, head? }`: the checkpoint, written as a step starts: the git head of the folder (read from the `.git` files like `git-branch.ts`) when there is one;
   - `op.step.done` `{ step, receipt }`, `op.step.failed` `{ step, reason }`;
   - `op.compensate.propose` `{ step }`, `op.compensate.done` `{ step, receipt }`, `op.compensate.declined` `{ step }`;
   - `op.stop`: the human stops the operation; "done" and "compensated" follow from the steps.
   Only ZenArch (source automation `zenarch`) writes the step and compensation ops, and only in order; the fold refuses them from any other source or out of order, like receipts.
2. **A step** is an action envelope (P3-040: kind, target, parameters) run through `requestAction`. Steps run one at a time, in order. The next step starts only after the last one's receipt.
3. **A compensation** is one of:
   - `git`: built from the checkpoint and the step's receipt, as the undo line (`git revert --no-edit <from>..<to>` or `git restore -- <files>`), shown to copy; the human runs it and marks the card "handled" (ZenArch runs no shell line; board question Q27);
   - an action envelope given when the operation was created (for example a tool's own "delete the post");
   - `none`: the effect cannot be undone (a sent message); the card says so and offers "mark as handled".
4. **After a failed step** (P7-063): ZenArch proposes the compensation of the last done step as an action card at its own level, and waits. Approved: it runs through `requestAction` and leaves a receipt; declined: it is recorded and the next one is proposed. Then the step before, down to the first. ZenArch never runs one by itself, whatever its level (board Q10, A). The human can stop the chain; the operation ends `stopped` with what was left listed.
5. **What is shown.** Each step with its checkpoint, receipt, effect and undo; a compensation `none` says "cannot be undone: <effect>".

## Entity changes
- Control log `operations.jsonl`.
- Audit actions `op.create`, `op.accept`, `op.compensate.propose`, `op.compensate.answer`.

## Files and contracts
| File | Change |
|---|---|
| `src/core/operations.ts` (new) | pure `foldOperations(records)`; `createOperation`, `acceptOperation` (human only) |
| `src/core/compensation.ts` (new) | pure `nextCompensation(op)` (reverse order, skips answered steps) and `compensationFor(step, checkpoint, receipt)` |
| `src/core/operation-runner.ts` (new) | runs steps and proposes compensations through `requestAction`; waits for P3-040 |

## Limits
- At most 20 steps per operation and 10 running operations.

## Tests
- Fold: an op from a lead source for a step is a problem, never applied; a torn line is skipped.
- Reverse order: steps 1 and 2 done, step 3 failed: proposals for 2 then 1; a declined one moves on.
- A compensation `none` is never run.
- **Milestone M7-D** (P7-065): with fake steps, a failed step is undone, each compensation approved first.

## Board questions
- **Q10**: answered A by the standing answer of 15/12/2026.

## Split
P7-062 (records and fold), P7-067 (compensation of a step, pure), P7-063 (proposals after a failed step), P7-068 (UI of an operation), P7-065 (test), P7-066 (docs).
