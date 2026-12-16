# Budgets and the post-write secret check

Two guards that watch what agents do without slowing them down. Design: [docs/design/P4-006-budgets-secret-check.md](design/P4-006-budgets-secret-check.md).

## Budgets
> State (16/12/2026): the rules, the check, the counters and the stop are built. A `stop` budget makes the policy engine deny the session's next request, with the reason, and audits it. By default no budget stops anything; one warn-only line appears under "Needs you" when the status line reports the 5-hour limit at 80 % or more. A rule you write for `limit-5h-percent` replaces it. There is no Settings card yet; `POST /api/budgets` is the way (see below).

A budget rule:
```json
{ "project": "site", "metric": "tool-calls", "limit": 500, "action": "stop" }
```
- `metric`: `tool-calls` (the session's `PreToolUse` lines), `minutes` (since the session started) or `limit-5h-percent` (the share of the 5-hour limit, when the status line reports it). Money is not a metric: ZenArch records no cost.
- `action`: `warn` adds a line for you; `stop` makes the policy engine deny the session's next request, with the reason, in normal mode and in godmode. **ZenArch never kills an agent process.**
- `agent` and `project` are optional. For each metric and action, the most specific rule that matches applies, so a project rule can be looser or stricter than the general one. On a tie the lowest limit wins.

### Set them in the cockpit
`GET /api/budgets` lists the rules; `POST /api/budgets` with `{ rules, confirm: true }` replaces the list (the card sends the whole new list to add or remove one). It passes the start token, same-origin, JSON and size checks of every write route, saves with the human source and audits `budgets.change` with the rules before and after in plain words. A bad rule (an unknown metric, a limit of zero or less, an unknown field, more than 200 rules) is refused and nothing is written. No plugin, agent or MCP tool reaches it, and the phone listener does not serve it.

### How a stop works
- The rules are in `<home>/control/budgets.json`. Only the human changes them; a change from another source is refused and audited (`budgets.refused`), and each accepted one is audited (`budgets.change`).
- The server counts each session from today's and yesterday's journal every 10 seconds, and writes the sessions over a `stop` budget to `<home>/control/budget-stops.json` (at most 100 short entries, with the time it was written). It keeps the counts in memory and reads only the lines added since the last tick (a torn last line waits for the next tick; a day that leaves the window, or a file that shrank or was replaced, starts the count again). With no `stop` rule it reads no journal at all. A new stop is one audit entry, `budget.stop`.
- The policy hooks read that one file (at most 64 KiB; a missing, larger or damaged file stops nobody). A file older than 24 hours is ignored, so a stop never outlives its reason when the server is off; the server writes an unchanged file again every hour. The engine answers `deny` with the rule `budget` and the reason, after the fixed deny list and the stop, before the autonomy rules. A budget can only add a refusal; it never allows anything. The denial shows in the policy inbox and the audit like any other.
- A session can pass its limit by the calls made before the next 10-second count; the stop then holds from the next request. A session older than two days is counted from the start of yesterday.
- The 5-hour limit is shared: a `stop` rule on it stops every session while the status line reports it over the limit.

Code: `src/core/budgets.ts` (the check), `src/core/budget-counters.ts` (counters from the journal), `src/core/budget-store.ts` (the rules) and `src/core/budget-stop.ts` (the stops).

## The post-write secret check
After Claude Code runs `Write` or `Edit`, the observer hook reads the file it just wrote (at most 1 MB, text only) and runs the same secret scanner that redacts the journal (`src/sensors/written-secrets.mjs`). If it finds a key, a token or a password:
1. the journal gets one `secret.written` line with the file path and the kinds found, **never the secret**;
2. the situation report lists the file under **Needs you** ("check the file and rotate the key"), by name only unless the report is built with paths;
3. the server writes one audit entry per line (`secret.written`, the file name and the kinds), once a minute.

ZenArch never edits or deletes the file: you decide. Other file tools (MultiEdit, NotebookEdit) are not checked yet, because the hooks reference does not document their input fields ([TO VERIFY], https://code.claude.com/docs/en/hooks, read 15/12/2026).
