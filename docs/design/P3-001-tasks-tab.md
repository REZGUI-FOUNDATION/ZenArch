# P3-001: Tasks tab, Kanban and recurring tasks with a calendar

Task [P3-001](../../tasks/phase-3.md), milestone M3-A. Status: design, written 15/12/2026 by the phase 3 cloud run.

## Problem
Phase 3 turns a goal in plain words into work done by a delegated lead (P3-003). The human needs one place to see that work: what waits, what runs, what is done, and what comes back every day or week. The sidebar already shows **Tasks, Phase 3** as a placeholder. The milestone asks that a recurring task runs 7 days unattended.

## Options
| Option | Verdict |
|---|---|
| A. Read the tasks of each tool (an agent company's issues, a session's todo list) and show them | Rule 7 says connect, do not rebuild, but those are the tools' own tasks. ZenArch still needs its own task for a goal it hands out. Their tasks stay visible on the map. |
| B. ZenArch's own task records in the control state, shown as a Kanban, with recurring templates and a calendar | **Recommended** |
| C. A full project tool (sprints, estimates, dependencies) | Out of scope: phase 3 is orders, not project management. |

## Recommendation
1. **Task record** (control log `tasks.jsonl`, P3-007): `id`, `title` (at most 200 characters), `goal` (Markdown, at most 16 KiB), `status`, `project?` (a folder ZenArch already knows), `assignee?` (`{ kind: "human" }` or `{ kind: "lead", agent }`, P3-002), `recurring?` (template id), `evidence?` (P3-008), `created`, `updated`, and the `source` of each change.
2. **Statuses**, one Kanban column each: `inbox` (new, not handed out), `ready` (brief written, waits for a lead or a slot), `doing`, `waiting` (waits for the human: an exception, or a human step of P3-006), `review` (the lead says done; the evidence is shown), `done`, and `cancelled` (hidden by default). A move to `done` follows the evidence rule of P3-008.
3. **Recurring template**: a task record with `every` instead of a status. Rule, in local time: `{ every: "day" | "week" | "month", at: "HH:MM", days?: [0..6] (week), day?: 1..28 (month) }`. A pure `nextRun(rule, after, timeZone)` computes the next time; days 29 to 31 are refused so every month has the day. No cron syntax: easier to read and to test.
4. **Scheduler**: a core tick once a minute (like `decisions-clean.ts`). When a template is due, it appends one task with `source: { kind: "automation", id: <template> }` in `inbox` (or `ready` if the template names a lead), and audits it. It runs only while ZenArch runs. What happens to runs missed while ZenArch was off is board question Q2; until the answer, missed runs are skipped and one audit line says how many.
5. **Calendar**: a month view of the next runs of each template (computed, never stored) and the tasks created on each day.
6. **Writes**: the board's writes go through `/api/tasks` with the checks of `src/server/write.ts`. Agents create or move tasks only through the MCP and CLI actions of P3-004, under the policy engine.

## Entity changes
- Control log `tasks.jsonl` (records `task.create`, `task.edit`, `task.move`, `task.archive`).
- Audit actions with the same names, plus `task.recurring.run` and `task.recurring.missed`.

## Security under the policy engine and rule 14
- The browser never sends a path: `project` is an index into the folders ZenArch knows, as in `launch.ts`.
- The scheduler only creates tasks. Handing a task to a lead is a delegation (P3-003) and passes the policy engine like any action.
- Task text is the human's text. It is shown escaped and is never run.

## Tests
- Fold: create, edit, move, archive give the expected board; a move from an unknown status is refused.
- `nextRun`: day, week and month rules, a daylight-saving change in a zone that has one, the end of a month, a leap year.
- **Milestone M3-A (fake clock):** a daily and a weekly template run 7 simulated days; exactly the expected tasks exist, each once, each audited; a restart in the middle creates no duplicate.
- Route: same-origin JSON only, 16 KiB limit, every write audited.

## Board questions
- **Q2**: runs missed while ZenArch was off.
- **Q3**: the layout of the Tasks tab (columns and where the calendar sits).

## Split
Rows P3-013 to P3-022 in [tasks/phase-3.md](../../tasks/phase-3.md).
