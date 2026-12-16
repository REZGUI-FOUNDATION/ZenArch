# Run log, phase 7

One line per task taken by the unattended cloud run `phase-7` (board brief of 15/12/2026). State: merged, open (with the reason) or skipped.

The run takes its rows with `node scripts/tasks.mjs next --run phase-7` (PR #395 added the run to `tasks/runs.md`). P7-080 and P7-081 stay with the board.

| Task | PR | State | Result |
|---|---|---|---|
| P7-001, P7-002 | #398 | merged | Design notes for multi-level delegation and teams; rows P7-011 to P7-013; board question Q7 answered A by the standing answer |
| P7-020 | #404 | merged | Design note for the review gate: model-free checks, an independent reviewer, "done" waits only when the human turns the gate on; rows P7-027 and P7-028; Q8 answered A by the standing answer |
| P7-040, P7-041, P7-060, P7-061 | #409 | merged | Design notes for the Models tab and routing, model-free evals, linked operations and the context bridge; rows P7-048 to P7-050 and P7-067 to P7-069; Q9 and Q10 answered A by the standing answer |
| P7-003 | #413 | merged | `delegations.ts`: a child delegation names its `parent`; the level comes from the chain (at most 3); past it, a cycle, or a session that does not hold the parent: refused, audited `delegation.refused`, nothing written |
| P7-005 | #420 | merged | `src/core/teams.ts`: control document `teams.json`, one lead per team who is also a member, human source only, each change audited `team.change` with the team id and the change only |
| P7-007 | #426 | merged | `limits.ts`: `childStart` (pure) starts a child task when a slot is free, keeps it queued when a lead outside its chain may end, and refuses it at once when every running lead is its ancestor; a child's lead counts against the cap |
| P7-011 | #432 | merged | `brief.ts`: `briefFor(task, { level, parent })` adds the parent task and "level N of 3"; level 3 says do not delegate again; a level-1 brief is unchanged |
| P7-021 | #440 | merged | `src/core/review-checks.ts`: three checks by rules on a receipt's proof (`test-ran`, `diff-exists`, `paths-in-folder`), pure and table driven; never a model, never a command run |
| P7-027 | #443 | merged | `src/core/review.ts`: control document `review.json` (gate on or off, extra test commands, a proposed reviewer per folder), off by default, human source only, audited `review.change` with field names only |
| P7-042 | #450 | merged | `src/core/models.ts`: pure model list, one row per session (its model as its tool reports it) and per saved gateway (its picked model, its list after a Refresh), else "not recorded" with the reason; no key, no full path |
| P7-045 | #456 | merged | `src/core/eval-runner.ts`: pure `judge` of an eval task's checks (the review checks, file exists, file contains, command ran) on the target's proof and files inside the folder; `eval.result` through the bus, the audit log and the journal, with no goal or report text |
| P7-050 | #474 | merged | `src/core/evals.ts`: eval sets in the control document `evals.json` (name, folder, tasks with checks by rules), human source only, audited `eval.change` with the set id only; paths stay inside the set's folder |
| P7-062 | #485 | merged | `src/core/operations.ts`: control log `operations`, pure fold; the human creates or accepts, a lead proposes; only ZenArch records steps and compensations, and only in order; out-of-order or wrong-source records are problems, never applied |
| P7-067 | #489 | merged | compensationFor and nextCompensation; 3 tests pass |
| P7-044 | #495 | merged | routing.json, routeFor and setRouting (human only, audited routing.change); 4 tests pass |
| P7-064 | #500 | merged | buildPack: brief, hand-over, receipts, reports, each labelled and gated; 64 KiB; 3 tests pass |
| P7-063 | #509 | merged | proposeNext and answerCompensation (approve, handled, decline); git lines shown to copy, board question Q27; row P7-070 added; 2 tests pass |
| P7-022 | #515 | merged | review-step.ts (reviewer of another tree, human assigns, verdict receipt) and the receipt field review; row P7-029 added; 4 tests pass |
| P7-023 | #523 | merged | send-back.ts: a fail verdict, or a failed check with the gate on, returns the task to its lead; 3 send-backs then held; 4 tests pass |
| P7-029 | #531 | merged | review-gate.ts and the done gate in moveTask: with review.json on, a non-human done of a delegated task waits for a reviewer pass; 3 tests pass |
| P7-025 | #536 | merged | test/review-weak-result.test.ts: no test run and a file outside the folder are sent back; a good result stays in review; 1 test passes |
| P7-004 | #542 | merged | task.delegate action kind and delegate.ts (may-lead mark, team, asker, depth, cap) through requestAction; rows P7-014 and P7-015 added; tests pass |
| P7-014 | #570 | merged | tree-approvals.ts: an agent's first child task in a tree asks the human whatever the autonomy rules say; approveTree (human only, audited); 1 test passes |
| P7-065 | #573 | merged | test/linked-operation-undo.test.ts: a fake operation fails at step 3, steps 2 then 1 are undone, each after the human approves; 1 test passes |
| P7-015 | #577 | merged | zenarch_delegate in channel mode: a task.delegate request with the channel's session; 2 tests pass |
| P7-028 | #579 | merged | action kind task.review (handler: verdict then send back) and the MCP tool zenarch_review_task; 2 tests pass |
| P7-006 | #580 | merged | roll-up.ts: a child's report is announced to the parent's lead (gated), and the parent's report links each child's report and receipt; 2 tests pass |
| P7-009 | #582 | merged | test/three-levels.test.ts: down three levels with zenarch_delegate, level 4 refused, back up with reports that link each level's receipt; 1 test passes |
| P7-010 | (this PR) | open | docs/delegation.md: several levels, ask once per tree, reports up, teams |
