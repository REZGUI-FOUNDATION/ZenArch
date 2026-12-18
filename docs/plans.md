# Plans: the routes and the records

ZenArch plans and leads (design: [P7-090](design/P7-090-zenarch-leads.md)). The person types a goal, the connected model writes a plan, the person accepts it (or godmode starts it at once), and ZenArch runs it step by step. This page is the contract for the plan board (P7-095). Every path needs the usual token and, for a POST, a same-origin JSON body of at most 16 KiB (`readJsonWrite`). A paired phone gets 403 on all of them. Errors are `{ "error": "sentence" }` with the status below.

## The plan shape
```json
{ "goal": "string", "steps": [ { "id": "s1", "title": "string", "role": "research|design|build|test|review|write|human|other",
  "who": { "kind": "agent|team|human|any", "id": "register or team id, optional" }, "after": ["earlier step ids"],
  "check": { "kind": "tests|file|review|human", "detail": "string" }, "limits": { "minutes": 60, "attempts": 2 } } ] }
```
At most 20 steps, 1 or 2 attempts, 1 to 480 minutes, `after` names earlier steps only, ids are lower-case words (`^[a-z][a-z0-9-]{0,19}$`).

## Routes
| Route | Body | Answer |
|---|---|---|
| `POST /api/plan` | `{ goal, recipe?, project?, godmode? }` | `200` ndjson, one JSON per line (below) |
| `POST /api/plan/accept` | `{ planId }` | `200 { plan }`; `409` if it is not a proposal |
| `POST /api/plan/change` | `{ planId, plan, confirm? }` | `200 { plan, changes }`; before acceptance it is free; after it, without `confirm: true` it is `409 { needsConfirm: true, changes }` and nothing is written; `400` for a bad plan |
| `POST /api/plan/stop` | `{ planId }` | `200 { plan }` |
| `POST /api/plan/answer` | `{ planId, answer, step?, who?, reason? }` | `200 { plan }`; `answer` is `resume` (after a budget pause), `retry` (a failed step, with an optional new `who`), `pass` or `fail` (the verdict of a `human` check, needs `step`) |
| `GET /api/plans` | | `{ plans: [plan view] }`, newest first |
| `GET /api/plans/<planId>` | | `{ plan: plan view }`, `404` when unknown |
| `GET /api/plan/recipes` | | `{ recipes: [{ id, name, builtin, steps }], damaged }` |
| `POST /api/plan/recipes` | `{ name, plan, goal? }` | `200 { recipe }`: the goal words (default `plan.goal`) become `{goal}` blanks |

`planId` is the id of the linked operation (`op-` and 8 hex digits). `project` is the index of a folder opened before (as in `/api/tasks`). `godmode: true` is what the UI sends when its godmode bar is on; it starts the plan at once only if the policy also has godmode on, otherwise the plan waits for the accept.

### The stream of `POST /api/plan`
Lines, in this order:
1. `{ "step": "asking" }` when the model is asked (not for a recipe).
2. Then one of:
   - `{ "plan": <plan>, "planId": "op-...", "stages": [["s1"],["s2","s3"]], "mode": "normal|godmode", "accepted": false|true }`
   - `{ "error": "sentence", "code": "ZEN-PLAN-01" | "no-model" | "held" | "recipe" | <gateway code>, "connect": true }` (`connect` only for `no-model`: show the connect screen). `held` means the goal held protected data and nothing was sent.

`stages` are the columns of the board: a step sits one column right of the last step it needs.

### The plan view
```json
{ "id": "op-...", "title": "", "goal": "", "state": "proposed|accepted|running|paused|compensating|done|compensated|stopped",
  "pause": { "code": "ZEN-PLAN-02|ZEN-PLAN-03", "step": "s2", "reason": "" }, "stages": [["s1"]], "report": "markdown, once ended",
  "steps": [ { "id": "", "title": "", "role": "", "who": {}, "after": [], "check": {}, "limits": {},
    "state": "waiting|running|checking|done|failed", "attempt": 1, "task": "t-...", "agent": "", "receipt": "r-...",
    "sentBack": "reason of the last send-back", "reason": "why it failed", "verdict": "pass|fail", "started": "ISO", "comp": "proposed|done|declined" } ] }
```
A card is "sent back" when `attempt` is 2 or `sentBack` is set while `state` is `running`; "stopped" is `state: failed` with `reason: "stopped"`. Compensation cards after a stop use the routes of P7-068 (`comp`).

### The live event
The existing `/api/stream` sends `event: plan` with `data: { "plans": [plan view] }` to every open page of the PC (never to a phone) when a plan changes. Pages should also GET `/api/plans` at start.

## The records (for tests and tools)
Plans are linked operations in the control log `operations.jsonl` (P7-060). ZenArch creates one as `op.create` (source automation `zenarch`, a proposal); only the human writes `op.accept`, `op.stop`, `op.resume`, `op.step.retry`, `op.step.verdict` and `op.change`; only ZenArch writes `op.step.start`, `op.step.check`, `op.step.sendback`, `op.step.done`, `op.step.failed`, `op.pause` and the compensation records, each in order (the fold refuses the rest and lists it as a problem).

## How a step runs
**Who writes the plan (18/12/2026).** With a local gateway the request goes through the loopback client. When the assistant is Claude and Claude Code is installed, the plan is one headless run of your own Claude Code (board amendment of rule 4, 18/12/2026, see [chat.md](chat.md)): the system part goes as `--append-system-prompt`, the goal as the prompt, with no tool (`--tools ""`), one turn (`--max-turns 1`) and no session kept (`--no-session-persistence`); the wait is at most 3 minutes, Stop ends it, and a sign-in, limit or install fault comes back with its own words. Only when Claude Code cannot be found and a channel chat session proved it answers (a round trip, see [chat.md](chat.md), "What chat ready means"), the request goes to that interactive session through its inbox, the same channel path as the cockpit chat: a file in `<home>/plan-requests/` holds the request, the message names it, and the session answers with one `zenarch_reply` whose text starts with the request tag and then the JSON. The wait is at most 3 minutes and Stop ends it; the same parser and the same one retry apply. It is the person's own interactive session, never the Agent SDK. Each ask is audited as `plan.ask-session` (message id and length). The ask and the reply are visible in that chat. With no chat that answers and no gateway, the answer is `no-model` with the connect button.

A tick of the runner (every 5 seconds and after each write) starts each waiting step whose `after` steps are done, side by side within the lead cap (human steps take no slot). Each step becomes a task made and handed off through `requestAction` (bus, policy engine, audit log); a step goes to a new session (board answer Q5: only the person picks a live session). The check runs on the receipt: `tests` needs a test run that did not fail, `file` needs the file, `review` needs a reviewer `pass` receipt newer than the work, `human` needs the person's verdict. A failed check sends the step back once with the reason; the second failure fails the step, pauses the plan and raises `ZEN-PLAN-02`. A stop offers compensation cards for done steps (P7-063); ZenArch never runs one by itself. A budget `stop` rule over the plan's sessions pauses it with `ZEN-PLAN-03`. No model gives `ZEN-PLAN-01` only after two bad answers.
