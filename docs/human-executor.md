# You as an executor

Some steps of a task only you can do: sign in somewhere, plug in a device, approve a payment, make a call. ZenArch keeps such a step as part of the task. The task waits for you, and it goes on after you answer. Design: [design/P3-006-human-executor.md](design/P3-006-human-executor.md). Milestone M3-F.

## A human step
- It belongs to one task and holds the text of what to do (at most 2000 characters).
- It is `open`, then `done` or `declined`. A done step may carry your note; a declined step always carries your reason.
- While a task has an open step, the task is in `waiting`. When you answer its last open step, the task goes back to `doing`.
- It is stored in the task log, `control/tasks.jsonl` (records `step.open`, `step.done`, `step.declined`). See [control-state.md](control-state.md).

## Who opens one
- **You**, through `POST /api/tasks/step` with `{ id, text }` (see [tasks.md](tasks.md#routes-local-server-127001)). The Tasks tab has no button for it yet.
- **The lead that holds the task**, through the MCP tool `zenarch_ask_human`. That tool is not built yet (P3-035).

## Where you see it
Each open step is a **Your step** card in Needs you: in the Needs you tab and in the column of the Command tab. It is counted in the header and the badge like any other wait. The card shows:
- the step text and the task title;
- the short id of the lead that asked, when a lead asked;
- how long it has waited.

The step text may come from a lead. It is shown as plain text and never run.

## How you answer
- **Done**, with an optional note.
- **Can't do**, with a reason. The card asks for the reason before it sends.

Both go to `POST /api/tasks/step/answer`. The answer passes the same checks as every write route (start token, same origin, JSON), and is recorded as yours.

## What is kept, and who sees it
- Only you close a step. A close from an agent, an automation or a device is refused and never applied.
- The audit log keeps `step.open`, `step.done` and `step.declined` with the task, the step id and the sizes of the text and the note. It does not keep the text itself.
- Only the local page gets your steps. The MCP tools and `zenarch status` leave them out.

## What it does not do yet
- Send your note back to the lead on its channel (P3-054).
- Let a lead open a step (P3-035).
- Remind you of a step that waits for a long time.
