# P3-008: receipts with effect and undo; "done" refused without evidence

Task [P3-008](../../tasks/phase-3.md), milestone M3-H. Status: design, written 15/12/2026 by the phase 3 cloud run.

## Problem
A lead can say "done" when it is not. The roadmap exit condition: a "done" card is refused without concrete evidence (a diff, a test result or the changed file paths), and the agent's claim is shown apart from the proven result. ENTITY-MODEL, section 9: every finished action leaves a receipt with who asked, what ran, the evidence, the effect, and whether and how it can be undone.

## Options
| Option | Verdict |
|---|---|
| A. Trust the evidence the lead puts in its report | Refused: the claim would prove itself. |
| B. Proof from signals ZenArch recorded itself, kept apart from the lead's claim | **Recommended** |
| C. ZenArch runs the tests itself to check | Running code is an action of its own (L2); it can come later as an explicit, approved step. |

## Recommendation
1. **Receipt** (control log `receipts.jsonl`, P3-007): `{ id, task?, action, askedBy (source), ran (kind, target), claim (the lead's summary and evidence, as given), proof, effect, undo, at }`. `claim` and `proof` are separate fields and separate blocks on screen.
2. **Proof comes from signals only** (rule 13), recorded while the assigned session worked, between hand-off and report:
   - **files**: the paths of file-edit tool events of that session in the journal, with whether each still exists;
   - **commands**: shell commands of that session, as success (a `PostToolUse` event) or failure (a `PostToolUseFailure` event). The hooks page (https://code.claude.com/docs/en/hooks, read 15/12/2026) shows the Bash result as `stdout`, `stderr` and `interrupted`, with no exit-code field, so ZenArch records ran-and-succeeded or failed, never a number it did not see;
   - **diff**: optional, the commit range of the project folder from its git files (like `git-branch.ts`, no git process), when the head moved.
3. **Done gate**: a move to `done` needs at least one proof item. Without one the move is refused and audited, and the task stays in `review` with "no evidence". Whether the human may still close it, labelled "closed without evidence", is board question Q8.
4. **Effect and undo**: file edits give "undo: git, revert the range or restore the files", as a command shown to copy, never run by ZenArch; a sent message gives "undo: none". ZenArch shows the native undo of each tool and invents none (ENTITY-MODEL, section 9).

## Entity changes
- Control log `receipts.jsonl`.
- Audit actions `receipt.write`, `task.done.refused`.

## Security under the policy engine and rule 14
- Proof is read from the journal that the hooks write; a lead cannot write proof, only a claim.
- Undo commands are shown as text; running one is a new action through the policy engine.
- Paths are shown relative to the project folder; a path outside it is listed as such.

## Tests
- **Milestone M3-H:** a "done" with no file, command or diff proof is refused; the same task with one file-edit event in the journal is accepted.
- A failed command (`PostToolUseFailure`) is listed as failed and never counts as a passing test.
- The claim never fills the proof: a report that lists files the session never edited shows them under the claim only.
- Undo line: file edits give the git line; a message gives "none".

## Board questions
- **Q8**: may the human close a task without evidence.

## Split
Rows P3-057 to P3-063 in [tasks/phase-3.md](../../tasks/phase-3.md).
