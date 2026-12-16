# P6-090: self-repair and learning from repairs

Task [P6-090](../../tasks/phase-6.md), milestone M6-F. Status: design, accepted by the board on 16/12/2026. Sharing between installations is a separate design: [P6-091](P6-091-shared-learning.md).

## Problem
When something in ZenArch breaks, the human finds out late and repairs it by hand. Read in the code on 16/12/2026:

| Fault | What happens today |
|---|---|
| The server stops | The page says "Reconnecting" for ever; nothing starts the server again |
| A damaged last line in the audit log, or the clock went back | `AuditLog.append` throws, so every action fails |
| The Claude Code sensors were removed or moved | No event arrives and nothing says so; `sensors/heartbeat.json` is read by nobody |
| An isolated plugin crashed more than 3 times | It stays off |
| An adapter (agent company, protocol agent) does not answer | "Unavailable", tried again at the same pace |
| The disk is full | Not detected |

## Decisions of the board (16/12/2026)
1. Built after the rows of phase 6 and before phase 7.
2. ZenArch repairs levels 0, 1 and 2 alone. Level 3 asks in normal mode and runs alone in godmode. Level 4 is never done and never proposed, in any mode.
3. A small guardian runs with ZenArch and can be turned off in Settings.
4. An unknown fault: ZenArch offers to hand a redacted summary to the lead session, and sends nothing without a yes.
5. A remedy becomes automatic after 5 successes in a row without a rollback, and only after the human says yes once.

## Levels

| Level | Examples | Normal | Godmode |
|---|---|---|---|
| 0 Read | Try again, check, diagnose | alone | alone |
| 1 Parts of ZenArch | Restart the server, a plugin or an adapter | alone, recorded | alone, recorded |
| 2 Files of ZenArch | Remove a damaged index, start a new audit segment, bring back the last good settings | alone after a copy, then a notice | the same |
| 3 Outside ZenArch | Put back ZenArch's own sensor entries in the agent tool's settings, start a local agent company | asks | alone after a copy, then a notice |
| 4 Never | Loosen a protection, the deny lists, permissions, autonomy, trusted folders, keys, spending; delete a log; end an agent session | refused | refused |

**When level 3 runs alone** (board, 16/12/2026). Godmode belongs to a session, and a repair has no session. So two things must both be true: the godmode switch in the top bar says allowed, and the human turned on one setting made for this, `repairOutside: "godmode"`. The default is `"ask"`. Only the human changes it, each change is audited, and it is refused while everything is stopped. The Health page shows it. A step marked "always asks" in the core table asks even then. One narrower way exists: a promotion of one single remedy (part 5) stands in for the setting, never for the godmode switch.

Level 3 in godmode puts back only what the human accepted before: the sensor entries ZenArch itself wrote at setup, unchanged. A new hook, a changed command or any other permission change still asks, as everywhere in godmode (`GODMODE_ASKS`).

These repair levels are about repairs only. They do not replace the risk levels of the policy engine: a repair that acts goes through it, and the stricter answer wins.

**While a policy document is damaged** the engine refuses every action, so it would refuse its own repair. One narrow exception exists: a fixed remedy per document, level 2 at most, on that one document, after a copy. The result is never looser than the safe reading: stopped, godmode off, no trust, no autonomy rule that allows, no remembered approval. The personal deny list has no such remedy, because a lost entry cannot be excluded: it asks. The table is `SAFE_REPAIRS` in `src/core/repair/levels.ts`.

## Who repairs the repairer
A web page cannot start a program. If the server is dead, a Retry button has nobody to talk to. So a small part stays alive.

| Option | Verdict |
|---|---|
| A. A small guardian process that starts the server, watches its heartbeat and starts it again; after repeated crashes it serves a small safe page on the same port | **Chosen:** the port always answers, so Retry always works |
| B. The service manager of the operating system | Three behaviours to support, some need administrator rights |
| C. Retry in the page only | Does not help when the server is dead, the most important fault |

## Part 1: the connection and the Retry button
| State | Shown | Behaviour |
|---|---|---|
| Live | "Live" | A server heartbeat every 25 s; two missed ones mean the connection is lost |
| Lost | "Connection lost, try 2 of 3" and **Retry** | Waits 1, 2, then 4 s, each with a small random part; Retry tries now |
| Repairing | "ZenArch is repairing itself" and the current step | After 3 failed tries; keeps trying every 5 s while the guardian works |
| Repaired | "Connected again. Cause: ..." for a few seconds | The cause comes from the incident, or "not known" |
| Needs you | One sentence and one button for the proposed step | After the safe remedies are used up, or after 60 s with no answer from the port |

- The state machine is a pure function with its own tests. Never by colour alone. The area is announced politely, once per change.
- Waking the PC, coming back to the page and the browser's `online` event try at once.
- A refused token is not a lost connection: the page says so and shows how to sign in (P2-121).
- Every other connection uses the same badge and the same words: adapters, local models, channels, isolated plugins.

## Part 2: the guardian
- No package and no model. It starts `serve` as its child, with the same arguments and the same log file, and gets a heartbeat over the child's IPC channel every 5 s. No heartbeat for 30 s means frozen: the server is ended and started again. A PC that slept is not a freeze: a jump of the clock resets the wait.
- At most 3 restarts in 10 minutes, after 1, 2 and 4 s. Ten healthy minutes reset the count.
- Beyond that: **safe mode** on the same port and the same loopback address. No plugin, no adapter, no phone listener. It serves one static page with the reason, the last lines of the log (redacted), Retry, and "start without plugins". It keeps the token, host and origin checks of the normal server.
- `zenarch stop`, an update and a normal exit are not faults: no restart. The emergency stop does not stop the guardian, because it starts no action of an agent.
- Two guardians never run for one data home (the existing lock with its takeover rule).
- It never touches an agent or a session.
- Off in Settings, or `zenarch serve --no-guardian`. Its memory is measured by a script before it is on by default; the whole of ZenArch stays under the 200 MB goal.

## Part 3: the repair engine
One loop per part, one remedy at a time: **watch, diagnose, plan, act, verify, roll back**.
1. **Check:** `check(): { state: "ok" | "weak" | "broken", evidence }`. Read only, bounded, no secret in the evidence. Checks run at start, on a failure signal and at a slow pace, never in a tight loop.
2. **Diagnose:** plain rules from symptoms to a cause. No model.
3. **Remedy:** `{ id, cause, level, steps, verify, rollback }`. Steps come from a fixed list of functions in the core. A remedy never holds a command line, a path outside the data home or a web address.
4. **Act** through `requestAction` with the source `repair`, after a copy of what will change. The policy engine and the audit log see every step.
5. **Verify** with the same independent check, never with the remedy's own word. A failure rolls back, then tries the next remedy.

**Limits:** 3 tries in 10 minutes per part, then the part is set aside and the human is told. The emergency stop also stops repairs of levels 1 to 3.

**The audit log is special.** Every action is written there first, so the audit log cannot be repaired through the normal path. Its remedy: keep the damaged file as it is, start a new segment whose first entry says why and holds the hash of the old file. No line is ever deleted or rewritten, and `audit verify` shows the break and the reason. When the clock went back, the entry keeps the order by number and records both times.

`audit verify` answers 3 for a chain that holds across an explained break, 1 for a broken one and 0 for a whole one. A break is explained only when it is what a crash leaves: one last line that is not JSON or lost its end. A changed entry, a second damaged line, known entries that are gone, or an old file that changed later stay 1 ([audit.md](../audit.md)). This repair alone does not pass through `requestAction`, because its audit line has nowhere to go: it takes the same decision, and the first entry of the new segment is its line.

**First remedies.** What has a live effect in the running server today, and what waits for a user:

| Fault | Remedy | Level | Live today |
|---|---|---|---|
| Server down | The guardian | 1 | With P6-093 |
| Audit log: damaged last line, clock that went back | A new segment | 2 | Yes |
| Control document damaged | Made again, brought back strict, or asked: the table in [control-state.md](../control-state.md), "A damaged document" | 2 or asks | Yes |
| Sensor entries missing, partly missing or moved | Put back the entries the human accepted at the setup; new or changed entries always ask. Only the hooks, never the status line or a permission | 3 | Yes |
| Adapter silent | One more try, fewer polls (down to one in four), then tell the human to start the tool | 0 | Yes |
| Sensors silent, settings not readable, disk almost full | Tell the human. Nothing is deleted | - | Yes |
| Isolated plugin off | One clean start; if it does not stay up, set aside | 1 | No: `zenarch serve` loads no third-party plugin yet |
| Index damaged | Removed; the next reader builds it from the journal | 2 | No: nothing in the server reads `index.db` yet |

Sensors that the human removed (`zenarch setup --remove`, the undo of the connect card, `zenarch uninstall`) are a choice and not a fault: `control/sensors-accepted.json` remembers it. It holds a hash of the accepted entries, no path.

## Part 4: incidents and the Health page
Each repair leaves one incident: part, symptoms, cause, remedy, result, time taken, what the human decided. No message content, no secret, no path outside the data home. Kept in the journal as `repair.incident`.

The record (`src/core/repair/incident.ts`, version 1) is a whole picture of one try of one remedy. The newest record with the same `incident`, `try` and `remedy` wins.

| Field | Holds |
|---|---|
| `incident`, `try` | `inc-` and 8 hex digits for one fault of one part; 1, 2, 3, or 0 when nothing was tried |
| `part`, `state`, `symptom`, `evidence` | What the check saw: codes, numbers and short words |
| `cause`, `remedy`, `level`, `steps` | The diagnosis, the remedy (or null), its level, and each step with `ok` and `ms` |
| `result` | `started`, `repaired`, `rolled-back`, `rollback-failed`, `asked`, `declined`, `refused`, `set-aside`, `told` |
| `allowed`, `rule` | `alone`, `human` or `no`; the policy rule, or `tries`, `remedies`, `disk`, `audit` |
| `after`, `ms` | What the same check said afterwards (or null), and the time taken |

A record that still says `started` means that ZenArch stopped in the middle of that try.

**The routes** (P6-099, `src/server/health-route.ts`):

| Route | Does |
|---|---|
| `GET /api/health` | `{ v, state, parts, waiting, incidents, setting }`: each part with its state and what its repair does, the repairs that wait for a yes, the newest 30 tries of the last 14 days, and the setting. Read only |
| The event `health` on `GET /api/stream` | The same object, when a page connects, after each record and after each round of checks |
| `POST /api/policy/repair/answer` | `{ part, remedy, yes }`. Only the remedy that waits now; anything else is 409 and nothing runs |
| `POST /api/policy/repair/retry` | `{ part }`. The part leaves "set aside" and is checked and repaired at once, by the same levels as always |
| `POST /api/policy/repair/lesson` | `{ symptom, remedy, op }`, with `op` `promote` (also `confirm: true`), `refuse` or `undo` (part 5). The object of `GET /api/health` lists every lesson with its evidence in `lessons` |
| `/api/policy/repair` | Reads and changes `repairOutside` |

The writes act as the human, on the PC only, never from a paired phone. They are under `/api/policy`, so the fixed deny case D3 refuses an agent that calls them. Each is one line in the audit log first (`repair.answer`, `repair.retry`), with the part and the remedy only; without that line nothing runs. A record in the journal with another shape than the table above is not shown.

The **Health** page lists the parts with their state, the last incidents in plain words, and each remedy with its record on this PC. A quiet notice tells about levels 2 and 3; nothing rings for level 0 and 1.

## Part 5: learning
Plain counts, no model:

| What | How |
|---|---|
| Which remedy first | Success rate for the same symptom on this PC, with a small prior so one lucky try does not win |
| Promotion from "asks" to "alone" | Proposed after 5 successes in a row without a rollback; the human says yes once; level 4 never |
| Demotion | Two failures in a row put a remedy back to "asks" until the human looks |
| Early warning | The same fault in the same situation 3 times becomes a notice before it happens |
| Ageing | A lesson loses weight with time and is dropped when the part changes its major version |

**Protections:** a lesson comes only from a check ZenArch measured or from a decision of the human, never from a text written by an agent, a page or a file. The rules of level 4 sit in the core, where learning cannot reach them. Every lesson shows its evidence and is undone with one click.

**As built** (P6-100: the rules are pure in `src/core/repair/learning.ts`, the store is `src/core/repair/lessons.ts`). One lesson per symptom and remedy, in `control/repair-lessons.json`:
- **Order.** The score is the weighted share of successes, with two imaginary tries, one good and one bad. Remedies swap places only with others of the same level, so a lesson never puts a repair outside ZenArch before one inside it.
- **Proposal.** Five successes in a row, for a remedy that asks today and could run alone. The same fault again within ten minutes of a cure is not one more success. A no starts the count again.
- **What a promotion does.** For a level 3 remedy it stands for `repairOutside`, for this one symptom and remedy, and the godmode switch must still be on. For a remedy that went back to "asks" after failures, it lifts that. Your rules, the deny list and the stop still win.
- **What it can never do.** A step that always asks (`sensors.install`, `document.restore`), level 4 and unknown steps are never proposed, and a file changed by hand that says otherwise is not believed: the floor is checked again at the decision.
- **Demotion.** Two failures in a row, also for levels 1 and 2. It stays until the human undoes it or says yes to a new proposal. Level 0 only looks, so it never asks.
- **Ageing.** A result counts half after 60 days and nothing after 180. A promotion ends with its last success that still counts, with other steps, and with a new major version (before 1.0, a new minor one). Every part repaired today is ZenArch's own, so the version is ZenArch's.
- **Undo.** One call: a promotion goes back to where it began, a demotion back to the core table. Undoing a promotion also works while everything is stopped.
- **Where lessons come from.** The engine writes them from what the check measured, never from the journal or a text. Agents cannot write the file (D2) or call the route (D3). A damaged file teaches nothing, and the core table alone decides. Each change of state is one audit line, `repair.lesson`.

- **Early warning** (P6-110, `src/core/repair/warnings.ts`). The same part, symptom and cause for the third time in the last 14 days is in `warnings` of `GET /api/health`, also when each repair worked. A time counts when it was repaired, or when the fault is there now. A fault that went away by itself does not count, because a restart in the middle of a fault looks the same. It starts nothing. `POST /api/policy/repair/warning` with `part`, `symptom` and `cause` marks it as seen, and the count starts again.

## Part 6: an unknown fault
No cause matches: ZenArch writes a short summary (redacted by the secret scanner) and shows it whole on a card. With a yes it goes to the lead session as untrusted text through the send gate. The answer is a draft of a remedy built only from the fixed steps. It is tried on a copy of the data, then shown, then added after another yes.

**As built** (P6-101: `src/core/repair/unknown.ts` asks, `src/core/repair/learned.ts` keeps what came back):
- **What counts as unknown.** Nothing matches the fault and it lasted ten minutes, or every repair was tried and the fault is still there or came back. Not a fault whose repair you refused, by a no or by a rule.
- **Told first.** The Health page shows the fault with the exact text. Sending needs the hash of that text, so what you read is what goes out. It never sends alone, also not in godmode.
- **The way.** One task, the hand-off to a live session you marked as lead, and that session's report: the same actions, policy and audit lines as any other task. ZenArch starts no session and no model. With no lead, or none connected, it says so and offers nothing.
- **The report needs your rule.** Without an autonomy rule that lets this session call a tool of ZenArch, the policy stops its report, as for every hand-off. The view says so (`canReport` of each lead), and the question stays open until you allow it.
- **What leaves.** The part, the symptom, the codes and numbers of the check, the repairs that were tried, and the lists of steps and causes. The send gate looks at it, and a path in it stops the sending.
- **What comes back** is text. Only one block of JSON with a cause, steps and conditions can become a repair, and it passes the checker of a shared repair ([P6-091](P6-091-shared-learning.md)): level 2 at most, the steps of that part only, no step that always asks, no policy document. The level comes from the core table. Anything else is kept as words, and nothing runs.
- **Then it asks,** at every level, with the origin `local`. The yes that runs it also keeps it; a no takes it away. It asks each time until you promote it (part 5).
- **Changed from the first design:** no try on a copy of the data. A plugin or an adapter has no copy, and the normal try already checks the result and puts back what it can.
- **What it can cure today is little.** The list of steps is short, so many answers will be words only. New steps come with a release, never from an answer.

| Route | Does |
|---|---|
| `GET /api/policy/repair/unknown` | `{ faults, leads, waits, asks, learned, damaged }`. Also `unknown` in `GET /api/health` and in the event `health` |
| `POST /api/policy/repair/unknown` | `op`: `send` (`part`, `sha256`, `lead`), `later` (`part`, quiet for a day), `forget` (`id` of a learned repair). The person on the PC only, never a phone, never an agent (D3) |

## Tests
Each fault has a test that causes it, then sees it repaired or rolled back. A remedy that lies about its success is caught by the check. A loop of faults ends set aside. Levels: level 3 asks in normal mode; level 4 is refused in both modes.

## Limits
The numbers (3 tries, 10 minutes, 5 successes) are first values in one table, reviewed after a week of use.
