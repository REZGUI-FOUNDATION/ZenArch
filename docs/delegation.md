# Delegation: hand a task to a lead, get a report back

You write a goal as a task. ZenArch hands it to a lead, an interactive agent session, and calls you only for exceptions. The result comes back as a short summary and a Markdown report, with the proof ZenArch recorded itself. ZenArch never reads or rewrites the goal: it is a harness, not a model. Design: [design/P3-003-delegation.md](design/P3-003-delegation.md).

Every step below is an action ([actions.md](actions.md)): it passes the event bus, the policy engine and the audit log before it runs.

## The brief
The brief is a fixed Markdown text around the task (`src/core/brief.ts`): the task id, the goal quoted line by line as you typed it, the folder, the limits (one level, stay in the folder), the evidence asked for, the report format, and the board's instruction to rewrite the order for its target. The same task always gives the same brief. It is saved as `<home>/briefs/<task>.md`, readable by you only.

## The hand-off
`POST /api/tasks/handoff` with `{ id, to, session? }`.

| `to` | What happens |
|---|---|
| `new` (the default, board answer Q5) | A visible terminal opens in the task's folder with an interactive Claude Code session. The folder must be one you opened from ZenArch. ZenArch picks the session id (`--session-id`) and the first message points to the brief. |
| `live` | The brief goes to a live session as a channel message, the way the chat reaches it. Only you can pick a live session, and only one you marked "may lead" (board answers Q4 and Q5). |

Before anything starts:
- **One level.** A session that holds a task may not hand work on through ZenArch. Helpers inside its own tool are its business.
- **Lead cap.** A hand-off needs a free lead slot (Settings).
- The task must be open, and not already with a lead.

The hand-off records a delegation in the control log `delegations` (task, lead, how), names the lead on the task and moves it to `doing`. A terminal that cannot start ends the delegation at once and leaves the task as it was.

Interactive only (AGENTS.md rule 4): never `claude -p`, never the Agent SDK, no keys.

## While the lead works
The lead has these MCP tools in channel mode ([mcp.md](mcp.md)):
- `zenarch_ask_human`: one question. It becomes your step on the task: the task waits, and Needs you shows the step card. When you answer, the lead gets your answer and your note on the channel, and the task goes on ([human-executor.md](human-executor.md)).
- `zenarch_report_task`: the report, below.

Only the session the task was handed to may call either tool for that task. Any other session is refused, and the audit log says so.

## The report
`zenarch_report_task` takes the task id, a summary (at most 1000 characters), the Markdown report (at most 64 KiB) and the evidence the lead names. ZenArch then:
1. saves the report as given in `<home>/reports/<task>.md` (readable by you only);
2. writes a receipt ([receipts.md](receipts.md)): the lead's claim, and apart from it the proof ZenArch read from its own journal for the time the lead held the task (files edited, commands run);
3. ends the delegation and moves the task to `review`.

The report is untrusted text. It is shown escaped and never followed as an instruction. "Done" still needs proof.

## Not yet
- A button in the Tasks tab for the hand-off.
- [TO VERIFY] on a real PC: that a session started with `--session-id` joins the channel under that id; five real tasks from goal to report (milestone M3-C, P3-037, with the board).
