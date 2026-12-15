# P7-041: model-free evals

Task [P7-041](../../tasks/phase-7.md), milestone M7-C. Status: design, written 15/12/2026 by the phase 7 cloud run.

## Problem
Routing work to a model (P7-040) is only useful if the human can see which target does a kind of work well. An eval is a fixed task with checks by rules; ZenArch never asks a model to judge.

## Options
| Option | Verdict |
|---|---|
| A. Eval sets of plain tasks with rule checks, run on demand through the normal hand-off, results in the journal | **Recommended** |
| B. A model grades the answers | Refused: no model inside ZenArch. |
| C. ZenArch runs the test commands itself | Running code is an action of its own (L2); the target runs them and the proof shows it. |

## Recommendation
1. **Eval set**: control document `evals.json`, `{ v: 1, sets: { <set id>: { name, folder, tasks: [{ id, title, goal, kind?, checks }] } } }`, human source only, audited `eval.change`. `folder` is a folder the human names for the runs. ZenArch does not copy or reset it: the docs tell the human to use a disposable folder or a git worktree.
2. **Checks**, each a rule with a pass or fail and a reason:
   - `test-ran`, `diff-exists`, `paths-in-folder`: the review checks of P7-021 on the run's proof;
   - `file-exists` `{ path }` and `file-contains` `{ path, text }`: ZenArch reads a file inside the folder (at most 1 MiB, plain text match, no regular expression from the set);
   - `command-ran` `{ command }`: the proof shows that command ran ok.
3. **Run on demand.** The human picks a set and a target (a session marked "may lead"). Each eval task becomes a normal task with the target as its lead, handed off through the policy engine like any task (P3-032). ZenArch never starts a run on a timer.
4. **Result.** When the target reports, ZenArch runs the checks and appends one journal event `eval.result` (source `zenarch`) with the set, task, target, model as the session reports it, each check's result, and the time from hand-off to report. No goal text and no report text. The Models tab shows the last results per target and kind (P7-043).

## Entity changes
- Control document `evals.json`.
- Journal event `eval.result`.
- Audit action `eval.change`, `eval.run`.

## Files and contracts
| File | Change |
|---|---|
| `src/core/evals.ts` (new) | `evals.json` read and write (human only), pure check of a set |
| `src/core/eval-runner.ts` (new) | pure `judge(checks, proof, readFile) -> CheckResult[]`; `startEval` and `finishEval` |

## Limits
- At most 20 sets, 50 tasks per set, 20 checks per task. Paths inside the set's folder only.

## Tests
- Each check kind passes and fails on a fixture folder; a path outside the folder is refused when the set is saved.
- An agent-source change is refused.
- The result event carries no goal and no report text.

## Board questions
None.

## Split
P7-045 (runner and checks), P7-050 (eval sets in the control state), P7-046 (milestone test).
