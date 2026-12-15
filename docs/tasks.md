# Tasks and recurring tasks

ZenArch keeps its own tasks: the goals you hand out, what waits, what runs and what is done. They are stored in the control state (`control/tasks.jsonl`, see [control-state.md](control-state.md)), never in the rebuildable index. Design: [P3-001](design/P3-001-tasks-tab.md).

> State (15/12/2026): the records, the recurring scheduler and the server routes are built. The Tasks tab shows the Kanban: six columns, cancelled hidden (board answer Q3 in [design/BOARD_QUESTIONS_P3.md](design/BOARD_QUESTIONS_P3.md)); each card has a "Move to" menu. A "Calendar" switch at the top shows the month in place of the board: the coming runs of each recurring task (computed, never stored) and how many tasks were created each day (P3-020). It is in the Operations room and Headquarters levels; the seat level stays as it is. Handing a task to a lead comes with the policy engine.

## A task
| Field | What it is |
|---|---|
| `title` | One line, 1 to 200 characters. |
| `goal` | Your words, in Markdown, at most 16 KiB. Shown as text, never run. |
| `status` | One of the seven below. |
| `project` | A folder you opened before from ZenArch (optional). |
| `assignee` | You, or a lead agent (optional). |
| `recurring` | The recurring task that created it, if any. |

Every change is a record with its source: `human` (you, from the browser), `agent`, `automation` (the scheduler) or `device`.

## Statuses
| Status | Meaning |
|---|---|
| `inbox` | New; not handed out yet. |
| `ready` | Ready for a lead, waiting for one or for a free slot. |
| `doing` | A lead works on it. |
| `waiting` | It waits for you: a question, or a step only you can do. |
| `review` | The lead says it is done; the evidence is shown. |
| `done` | Finished. A "done" without evidence will be refused (phase 3, P3-008). |
| `cancelled` | Dropped. |

An archived task leaves the board and cannot move again. It stays in the log.

## Recurring tasks
A recurring task is a template with a rule, read in your time zone:

| Rule | Example |
|---|---|
| Every day | `{ "every": "day", "at": "09:00" }` |
| Every week, on some days | `{ "every": "week", "at": "18:30", "days": [1, 4] }` (0 is Sunday) |
| Every month, on one day | `{ "every": "month", "at": "07:00", "day": 1 }` (1 to 28 only, so every month has it) |

- When clocks go forward and the time does not exist that day, the task runs one hour later on the wall clock. When clocks go back and the time happens twice, it runs the first time.
- Once a minute, while ZenArch runs, the scheduler creates each task that is due, once. Its status is `ready` when the template names someone, else `inbox`. Each run is audited (`task.recurring.run`).
- **Runs missed while ZenArch was off: one catch-up run at start.** When ZenArch starts, a recurring task that missed runs gets one task for its latest missed run, however many it missed (board, 15/12/2026). That run is audited with `catchUp: true`, and the others are counted in one audit line (`task.recurring.missed`). After start, a run seen more than 2 minutes late is skipped and counted the same way.
- The scheduler only creates tasks. It never starts an agent.

## Routes (local server, `127.0.0.1`)
All writes need the start token, a same-origin request and a JSON body of at most 16 KiB. Each write is audited without the goal text.

| Route | What it does |
|---|---|
| `GET /api/tasks` | The tasks (add `?archived=1` for archived ones too) and the active recurring templates. |
| `GET /api/tasks/calendar?from=&to=` | The coming runs of the active recurring tasks between two times (at most 42 days), computed and never stored. Read only. |
| `GET /api/tasks/receipts?task=` | The receipts of one task: the claim, the proof, the effect and the undo line (see [receipts.md](receipts.md)). Read only. |
| `POST /api/tasks` | Create: `{ title, goal?, project?, assignee? }`. `project` is the index of a folder in your recent folders, never a path. |
| `POST /api/tasks/edit` | Change fields: `{ id, ... }`. `assignee: null` clears it. |
| `POST /api/tasks/move` | `{ id, status }`. |
| `POST /api/tasks/archive` | `{ id }`. |
| `POST /api/tasks/recurring` | `{ fields, rule, timeZone }`; `timeZone` is your browser's zone name, for example `Africa/Algiers`. |
| `POST /api/tasks/recurring/archive` | `{ id }`: the template stops. |
| `POST /api/tasks/step` | Ask for a human step: `{ id, text }` (at most 2000 characters). The task waits. |
| `POST /api/tasks/step/answer` | `{ id, step, answer, note? }`. `answer` is `done` or `declined`; a decline needs a reason in `note`. |

## The done gate
A task reaches `done` only with proof that ZenArch recorded itself: a receipt of the task with at least one file edit, command or commit range read from the hooks. The lead's own report is a claim, never proof.
- A move to `done` from any source but you, with no proof, is refused. The task stays where it was, and the audit log gets `task.done.refused`.
- You may close a task without proof. The task then keeps the label "closed by you, no evidence" for good (board, 15/12/2026). The audit entry of that move says `noEvidence: true`.

Design: [design/P3-008-receipts.md](design/P3-008-receipts.md).

## Human steps
Some steps only you can do: sign in somewhere, plug in a device, approve a payment. A step can be opened by you or, later, by the lead that holds the task. While a step is open, the task is in `waiting`. When you answer its last open step, the task goes back to `doing`. Only you can close a step: a close from any other source is refused and never applied. The audit log keeps the step id and the sizes of the text and the note, not the text itself. Each open step is a "Your step" card in Needs you (the tab and the column on the Command tab), counted in the header like any other wait. The card shows the step, the task and the lead that asked. **Done** takes an optional note; **Can't do** needs a reason. Only the local page gets the steps: the MCP tools and `zenarch status` leave them out. More: [human-executor.md](human-executor.md). Design: [design/P3-006-human-executor.md](design/P3-006-human-executor.md).

## What it does not do
- It does not read or change the tasks of other tools. Their own tasks stay in those tools and on the map.
- It does not run anything on a schedule except creating the task.
- It does not send your goal anywhere. A lead gets it only when you hand the task out (phase 3, delegation).
