# Receipts: claim, proof, effect and undo

When a lead says a task is done, ZenArch keeps a receipt. The receipt separates what the lead **says** (the claim) from what ZenArch **saw** (the proof). A task reaches `done` only with proof. Design: [design/P3-008-receipts.md](design/P3-008-receipts.md).

## What a receipt holds
| Field | What it is |
|---|---|
| `task` | The task it belongs to. |
| `askedBy`, `ran` | Who asked, and what ran (for example a session of the register). |
| `claim` | The lead's summary and Markdown report, kept exactly as given. It is untrusted text: shown escaped, never run, and never counted as proof. |
| `proof` | What ZenArch recorded itself, from the hooks only (rule 13): `files` the session edited (and whether each still exists), `commands` it ran (ok or failed), and an optional commit range `diff`. |
| `effect` | What changed, in a few words. |
| `undo` | The tool's own undo, as a line to copy, or `none`. |

Receipts live in `<home>/control/receipts.jsonl` (see [control-state.md](control-state.md)). Only ZenArch writes them. A line from any other source is reported as a problem and never read as a receipt, so a lead cannot forge proof.

## Where the proof comes from
- **Files**: Edit, Write and NotebookEdit events that succeeded, from the session that held the task, between hand-off and report. A file inside the project is shown relative to it; a file outside is shown as recorded.
- **Commands**: Bash events of that session. A `PostToolUse` event counts as ok, and a `PostToolUseFailure` event counts as failed. The hooks give no exit code, so ZenArch shows none (hooks reference, read 15/12/2026: https://code.claude.com/docs/en/hooks).
- A file that the lead's report lists, but that the session never edited, appears under the claim only.

## The done gate
- A move to `done` needs at least one proof item: a file, a command (even a failed one) or a commit range.
- Without proof, a move from any source but you is refused. The task stays where it was, and the audit log gets `task.done.refused`.
- You may close a task without proof. The task keeps the label "closed by you, no evidence" for good (board, 15/12/2026).

## Undo: honest, and never run
- A commit range gives `git revert --no-edit <from>..<to>`.
- Edited files that still exist give `git restore -- '<path>' ...`.
- Anything else (a command that ran, a message that was sent) gives `none`. ZenArch invents no undo.
- ZenArch shows the line to copy and never runs it. Running it would be a new action, through the policy engine.
- Paths are quoted for a POSIX shell (macOS, Linux, Git Bash on Windows). PowerShell and cmd quote differently.

## On screen (P3-062)
- A task card in Review or Done has a **Receipt** button. It opens the receipts of that task, newest first, from `GET /api/tasks/receipts?task=<id>` (read only).
- Each receipt shows four parts, in this order: **what the lead says** (the claim), **what ZenArch saw** (the proof), the **effect**, and the **undo**.
- The claim is marked as the lead's own words, never proof. Its report stays plain text: never rendered as Markdown, never run.
- Each proof line has a mark and a word, never colour alone: ✓ ok, – no longer there (a file), ✗ failed (a command). The commit range comes first, then the files, then the commands.
- The undo line has a Copy button and says that ZenArch never runs it. "none" reads as "None: this tool has no undo".

Code: `src/core/receipts.ts`, `src/core/proof.ts`, `src/core/undo.ts`, and the gate in `moveTask` (`src/core/tasks.ts`); the panel in `ui/src/components/ReceiptPanel.tsx` and `ui/src/lib/receipts.ts`.
