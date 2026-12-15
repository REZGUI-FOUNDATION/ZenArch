# Budgets and the post-write secret check

Two guards that watch what agents do without slowing them down. Design: [docs/design/P4-006-budgets-secret-check.md](design/P4-006-budgets-secret-check.md).

## Budgets
> State (15/12/2026): the rules, the check and the counters are built. A `stop` budget does not stop anything yet: the policy engine that will deny the next request is not built (P2-032, then P4-041). By default no budget stops anything; one warn-only line appears under "Needs you" when the status line reports the 5-hour limit at 80 % or more. A rule you write for `limit-5h-percent` replaces it (board 15/12/2026, [Q5](design/BOARD_QUESTIONS_P45.md)).

A budget rule:
```json
{ "project": "site", "metric": "tool-calls", "limit": 500, "action": "stop" }
```
- `metric`: `tool-calls` (the session's `PreToolUse` lines), `minutes` (since the session started) or `limit-5h-percent` (the share of the 5-hour limit, when the status line reports it). Money is not a metric: ZenArch records no cost.
- `action`: `warn` adds a line for you; `stop` will make the policy engine deny the session's next permission request, with the reason. **ZenArch never kills an agent process.**
- `agent` and `project` are optional. For each metric and action, the most specific rule that matches applies, so a project rule can be looser or stricter than the general one. On a tie the lowest limit wins.

Code: `src/core/budgets.ts` (the check) and `src/core/budget-counters.ts` (counters from the journal).

## The post-write secret check
After Claude Code runs `Write` or `Edit`, the observer hook reads the file it just wrote (at most 1 MB, text only) and runs the same secret scanner that redacts the journal (`src/sensors/written-secrets.mjs`). If it finds a key, a token or a password:
1. the journal gets one `secret.written` line with the file path and the kinds found, **never the secret**;
2. the situation report lists the file under **Needs you** ("check the file and rotate the key"), by name only unless the report is built with paths;
3. the server writes one audit entry per line (`secret.written`, the file name and the kinds), once a minute.

ZenArch never edits or deletes the file: you decide. Other file tools (MultiEdit, NotebookEdit) are not checked yet, because the hooks reference does not document their input fields ([TO VERIFY], https://code.claude.com/docs/en/hooks, read 15/12/2026).
