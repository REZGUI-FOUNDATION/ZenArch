# Delegation: hand a task to a lead, get a report back

You write a goal as a task. ZenArch hands it to a lead, an interactive agent session, and calls you only for exceptions. The result comes back as a short summary and a Markdown report, with the proof ZenArch recorded itself. ZenArch never reads or rewrites the goal: it is a harness, not a model. Design: [design/P3-003-delegation.md](design/P3-003-delegation.md).

Every step below is an action ([actions.md](actions.md)): it passes the event bus, the policy engine and the audit log before it runs.

## The brief
The brief is a fixed Markdown text around the task (`src/core/brief.ts`): the task id, the goal quoted line by line as you typed it, the folder, the limits (one level, stay in the folder), the evidence asked for, the report format, and the board's instruction to rewrite the order for its target. If the title or the goal carries a known prompt injection mark (`src/sensors/injection.mjs`: hidden tag characters, bidirectional overrides, runs of zero-width characters, "ignore previous instructions" phrases, text posing as a system message), the brief has one warning line before the goal. The goal itself is never changed, and the scanner uses fixed patterns, so it finds the common shapes and misses new ones. The same task always gives the same brief. It is saved as `<home>/briefs/<task>.md`, readable by you only.

## The hand-off
`POST /api/tasks/handoff` with `{ id, to, session? }`.

| `to` | What happens |
|---|---|
| `new` (the default, board answer Q5) | A visible terminal opens in the task's folder with an interactive Claude Code session. The folder must be one you opened from ZenArch. ZenArch picks the session id (`--session-id`) and the first message points to the brief. |
| `live` | The brief goes to a live session as a channel message, the way the chat reaches it. Only you can pick a live session, and only one you marked "may lead" (board answers Q4 and Q5). |

Before anything starts:
- **No hand-off from a lead.** A session that holds a task may not hand work on with the hand-off. It may ask for a child task instead (see "Several levels"). Helpers inside its own tool are its business.
- **Lead cap.** A hand-off needs a free lead slot (Settings).
- The task must be open, and not already with a lead.

The hand-off records a delegation in the control log `delegations` (task, lead, how), names the lead on the task and moves it to `doing`. A terminal that cannot start ends the delegation at once and leaves the task as it was.

Interactive only (AGENTS.md rule 4): the lead is an interactive session in a terminal, never a `claude -p` run (headless runs are only for the cockpit chat and plans) and never the Agent SDK; no keys.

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

## Several levels (phase 7)
Design: [design/P7-001-multi-level-delegation.md](design/P7-001-multi-level-delegation.md), board answer Q7 (A).

A lead that holds a task may ask ZenArch for a child task with the MCP tool `zenarch_delegate` (`task`, `title`, `goal`, `lead`). It is the action `task.delegate`, so it passes the bus, the policy engine and the audit log first. The child is a normal task in the parent's folder, with its own delegation that names its `parent`.
- **Three levels at most**, fixed in the core. A task has at most 20 children, and a tree at most 100 tasks. A request past a limit is refused, audited (`delegation.refused` with the reason) and writes nothing.
- **The new lead** is marked "may lead", is not the asking session, and holds no task above it in the tree. When the asking lead leads a team, the new lead must be a member of that team.
- **The lead cap** counts the leads of every level. Over the cap, the child waits `ready` in its lead's queue. When every running lead is above the new child, the request is refused at once instead of waiting forever.
- **You are asked once per tree.** The first child task of a tree asks you, even when an autonomy rule would allow it. When you approve the tree (control log `tree-approvals`, audited `delegation.tree.approve`), later children of that tree go to the autonomy rules like any other action.
- **The child's brief** names the parent task and says "Level N of 3"; at level 3 it says not to delegate again.
- **Reports come up.** A child lead reports with `zenarch_report_task`, as at level 1. Its parent's lead then gets one channel message with the child task, its receipt and its summary (through the send gate). The parent's report gets a section, written by ZenArch, that links each child's report and receipt. Receipts stay per level: a parent never gets a child's proof as its own.

Milestone M7-A: `test/three-levels.test.ts` sends a fake task down three levels and back.

## Teams
A team is a named group of register agents with one lead, in the control document `teams.json` (`src/core/teams.ts`). Only you change a team, and each change is audited (`team.change`). A team never grants "may lead": it only narrows whom a team lead may hand work to.

## Not yet
- A button in the Tasks tab for the hand-off.
- The screen of a delegation tree and a button to approve a tree (P7-008), and the teams route and screen (P7-012, P7-013).
- [TO VERIFY] on a real PC: that a session started with `--session-id` joins the channel under that id; five real tasks from goal to report (milestone M3-C, P3-037, with the board).
