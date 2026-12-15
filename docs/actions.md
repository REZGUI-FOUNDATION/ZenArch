# Actions: the one path down

Everything an agent, the command line or the browser asks ZenArch to **do** is an action. Every action takes the same path, whoever asks: there is no other way to change a task, hand it to a lead, report on it, ask the human or take a file lock. Design: [design/P3-004-actions.md](design/P3-004-actions.md).

## The envelope
An action is one object: `{ kind, target, params, source }`. Code: `src/core/actions.ts`.

| Kind | Target | Params |
|---|---|---|
| `task.create` | none | `title`, `goal?`, `project?`, `assignee?`, `status?` (`inbox` or `ready`) |
| `task.edit` | a task id | at least one of `title`, `goal`, `project`, `assignee` |
| `task.move` | a task id | `status` |
| `task.handoff` | a task id | `to` (`new`, the default, or `live`), `session` (only with `live`) |
| `task.report` | a task id | `summary` (at most 1000 characters), `report?` (Markdown, at most 64 KiB), `evidence?` (at most 50 short lines) |
| `task.ask` | a task id | `question` (at most 2000 characters) |
| `lock.take` | an absolute file path | none |
| `lock.release` | an absolute file path | none |

The list is closed: any other kind is refused. Each kind has a pure check that refuses unknown fields, oversize text, a malformed task id and a relative path. The source is `human`, `agent`, `automation` or `device`; any source but the human names its id.

## The path
`requestAction(envelope)` in `src/core/request-action.ts`:

1. **Parameters.** A bad envelope is refused at once, with the rule `params`.
2. **Event bus.** `action.request` goes on the bus in bail mode, with the kind, the target, the source and the names of the fields (never their values). A guard may refuse; a guard that throws refuses. No guard can allow.
3. **Policy engine** (P2-032, [design/P2-030-policy-engine.md](design/P2-030-policy-engine.md)). The action is seen as the tool `mcp__zenarch__<kind>`: level L2, kind `call-mcp-tool`. The fixed deny list, the personal deny list and the autonomy rules apply. Damaged policy settings refuse.
4. **Audit log.** One line: `action.allow`, `action.ask` or `action.deny`, with the kind, the source, the rule and the reason. The line is written first: if the audit log refuses it, nothing runs.
5. **Handler.** Only after an allow does the core handler run. If it fails (an unknown task, a lock another session holds, a move to done without proof), a second line `action.fail` says why.

**A refused action writes nothing but its audit line** (milestone M3-D, `test/action-denied.test.ts`).

### "Ask"
In normal mode the engine asks for an L2 action that no rule allows.
- From the **human**: the human is the one asking, so it counts as their answer and the action runs.
- From **any other source**: the action does not run. It is audited as `action.ask`, and the caller is told that the human must allow it (board answer Q11). To let an agent act, add an autonomy rule for that agent and the kind `call-mcp-tool`, or do the action yourself from the browser.

## Who asks, and with which source
| Caller | Source | Where |
|---|---|---|
| Browser | `{ kind: "human" }`, after the token, Origin and write checks | `POST /api/tasks/handoff` (`src/server/handoff-route.ts`) |
| MCP server, channel mode only | `{ kind: "agent", id: <Claude Code session id> }` | `zenarch_task_create`, `zenarch_task_edit`, `zenarch_task_move`, `zenarch_report_task`, `zenarch_ask_human`, `zenarch_lock_take`, `zenarch_lock_release` (`src/mcp/actions.ts`); outside channel mode the server stays read only ([mcp.md](mcp.md)) |
| `zenarch task add`, `move` | `{ kind: "agent", id: "cli" }`, always | `src/cli/task.ts`. An agent can run `zenarch` from its own shell, so the command line cannot prove that you typed it (board answer Q6) |

`zenarch task list` only reads.

## Limits
- The engine sees every action as one MCP tool call of level L2. It does not yet tell a task move from a hand-off; an autonomy rule for `call-mcp-tool` covers all the actions of that agent.
- Actions always run in normal mode: godmode does not apply to them.
- An "ask" is not yet a card in Needs you; the action is simply not run.
