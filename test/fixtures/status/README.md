# Status reducer fixtures

Golden recordings for `foldStatus` (`test/status-golden.test.ts`).

Source: the real journal of the maintainer's PC (`~/.zenarch/events/2026-12-13.jsonl`, 13/12/2026, 12:39 to 12:47 UTC),
redacted by `scripts/fixture-from-journal.mjs`. Only an allow-list of fields is kept, session ids and working
directories are replaced by `s1..`/`/work/p1..`, ids by `e1..`, and times are shifted to start at 2026-01-01.
No prompt, message, path, tool input or tool output is kept.

| File | Slice |
| --- | --- |
| `busy-day.jsonl` | the whole journal of that day at the time (up to 300 records) |
| `stop-and-subagent.jsonl` | a short slice with `hook.stop` and `hook.subagent-stop` |
| `session-start.jsonl` | a short slice with `hook.session-start`, prompts and tool calls |

Regenerate (the journal keeps growing, so the slices change; pick the range you want):

    node scripts/fixture-from-journal.mjs <journal.jsonl> [--from ISO] [--to ISO] [--max N] > test/fixtures/status/<name>.jsonl
    UPDATE_GOLDEN=1 node --test test/status-golden.test.ts   # then review the .expected.json files by reading them

Event types seen in the real journal so far: `hook.pre-tool-use`, `hook.post-tool-use`, `hook.post-tool-use-failure`,
`hook.user-prompt-submit`, `hook.stop`, `hook.subagent-start`, `hook.subagent-stop`, `hook.session-start`.

Not yet seen in the real journal (not faked; the hand-built tests in `test/status.test.ts` cover them):

- `hook.permission-request` [TO COMPLETE] record later
- `hook.notification` [TO COMPLETE] record later
- `hook.stop-failure` [TO COMPLETE] record later
- `hook.session-end` [TO COMPLETE] record later
