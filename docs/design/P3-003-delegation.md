# P3-003: one-level delegation that returns a summary and a Markdown report

Task [P3-003](../../tasks/phase-3.md), milestone M3-C. Status: design, written 15/12/2026 by the phase 3 cloud run.

## Problem
The phase 3 goal: you give a goal in plain words; ZenArch hands it to a delegated lead and calls you only for exceptions; the result comes back as a short summary and a Markdown report, with evidence. ZenArch is a harness, not a model (AGENTS.md, refused list): it never understands the goal itself. Board decision of 14/12/2026: the lead the user picks rewrites each order for its target and attaches the skills it needs, in a format that target accepts.

## Options
| Option | Verdict |
|---|---|
| A. ZenArch rewrites the goal with a built-in model | Refused: no built-in model in the core. |
| B. ZenArch writes a fixed brief around the goal; an interactive lead session does the understanding and reports back through an MCP tool | **Recommended** |
| C. Run the lead in a non-interactive mode (`claude -p`, the Agent SDK) | Refused by rule 4. |

## Recommendation
1. **Brief** (pure function of the task): a Markdown text with the goal as typed, the project folder, the limits (one level, no new delegation through ZenArch, stay in the folder), the evidence asked for (P3-008: a diff, a test result or the changed file paths), the report format, and the board's instruction: rewrite this order for your target and attach the skills it needs, in a format that target accepts.
2. **Hand-off**, two ways, both interactive (rule 4):
   - to a **live session marked as lead** (P3-002): the brief goes in as a channel message, the way the chat already reaches a session;
   - to a **new session**: the existing launch flow (`launch.ts`) opens a visible terminal in the task's folder, with the brief as the first message.
   An agent company as a lead (creating an issue through its API) waits until that adapter can write; it is read only today.
3. **One level.** A delegation record (control log, P3-007) links task, lead and hand-off. A delegation request whose source is a lead of a running delegation is refused and audited. What the lead does inside its own tool (its own subagents) is that tool's business and is not shown as ZenArch delegation.
4. **Report back** through a new MCP tool `zenarch_report_task` in channel mode: `{ task, summary (at most 1000 characters), report (Markdown, at most 64 KiB), evidence }`. It is accepted only from the session the task was handed to (the channel already knows its own session id). The report is saved as `<home>/reports/<task>.md`; the task moves to `review`; a receipt is written (P3-008).
5. **Exceptions.** A second MCP tool `zenarch_ask_human` moves the task to `waiting` with the question; it shows in Needs you; the answer goes back on the channel.
6. **Every hand-off and every report is an action** under the policy engine (P2-032): the hand-off is level L2 (it starts work) unless the autonomy rules (P4-005) allow it; the report is a write from an agent source into ZenArch's own state.

## Entity changes
- Control log `delegations.jsonl`: `delegation.start`, `delegation.report`, `delegation.ask`, `delegation.end`.
- Folder `<home>/reports/` (owner-only), one Markdown file per task.
- Two MCP tools, only in channel mode.

## Security under the policy engine and rule 14
- The brief is built by the core; a plugin never sends work to another plugin's agent directly (rule 14): the hand-off passes the bus, the policy engine and the audit log.
- The report is untrusted text: shown as Markdown with the existing safe renderer, never run, never followed as an instruction by ZenArch.
- A report from any other session than the assigned one is refused and audited.

## Tests
- Brief: same task gives the same text; the goal is quoted, never merged into the instructions.
- One level: a delegation request from a lead source is refused, audited, writes nothing.
- Report: the assigned session's report is saved and moves the task to `review`; another session's report is refused; an oversize report is refused.
- **Milestone M3-C (live, board PC):** 5 real tasks go from goal to report without opening another tool.

## Board questions
- **Q5**: how a task reaches its lead by default.

## Split
Rows P3-030 to P3-038 in [tasks/phase-3.md](../../tasks/phase-3.md).
