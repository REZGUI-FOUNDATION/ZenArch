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

## Where you see a receipt
On the Tasks tab, a card in `review` or `done` has a **Receipts** fold. It shows each receipt of the task, newest first, in this order:
1. **What the lead says**: the claim, the summary and the Markdown report as plain text.
2. **What ZenArch saw**: the proof, meaning the commit range, the edited files (marked when a file is gone now), and the commands that ran or failed. An empty proof says so.
3. **Effect**, then **Undo**: the line to copy, with a note that ZenArch never runs it.

The fold reads `GET /api/tasks/receipts?task=<id>` (read only). It returns that task's receipts as stored.

Code: `src/core/receipts.ts`, `src/core/proof.ts`, `src/core/undo.ts`, the gate in `moveTask` (`src/core/tasks.ts`), and the panel `ui/src/components/ReceiptPanel.tsx`.
