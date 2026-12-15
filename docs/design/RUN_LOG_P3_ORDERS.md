# Run log, phase 3: actions and the hand-off to a lead

One line per task taken by the unattended cloud run `orders` (board brief of 15/12/2026). State: merged, open (with the reason) or waits for the board or another run.

The run takes its rows with `node scripts/tasks.mjs next --run orders`. It follows [P3-004](P3-004-actions.md), [P3-003](P3-003-delegation.md) and the answers in [BOARD_QUESTIONS_P3.md](BOARD_QUESTIONS_P3.md). Agent sessions start only in their official interactive mode (AGENTS.md rule 4). The policy engine (P2-032) belongs to the run `policy`; this run only calls it.

| Task | PR | State | Result |
|---|---|---|---|
| P3-039 | #458 | merged | `src/core/actions.ts`: the envelope `{ kind, target, params, source }`, the closed list of eight kinds and a pure parameter check per kind (unknown fields, oversize text, bad task ids, relative lock paths and a source with no id are refused). Tests: `test/actions.test.ts` |
| P3-040 | #465 | merged | `src/core/request-action.ts`: `requestAction()` checks the envelope, emits `action.request` (bail: a guard may refuse, a throwing guard refuses), asks the policy engine (tool `mcp__zenarch__<kind>`, L2 `call-mcp-tool`, mode normal), writes one audit line (`action.allow`, `action.ask`, `action.deny`), then runs the core handler (task create, edit, move; lock take, release). Damaged policy settings refuse. Board question Q11 (an agent's ask stops the action) answered by the standing answer. Tests: `test/request-action.test.ts` |
| P3-043 | #471 | merged | `test/action-denied.test.ts` (milestone M3-D): an action refused by an autonomy deny rule or the personal deny list writes no control file and exactly one `action.deny` audit line with the rule, and returns the reason; a denied lock is not taken |
| P3-032 | (this PR) | open | `src/core/handoff.ts`: the handler of `task.handoff` to a live session (marked "may lead", live on the channel, a free lead slot, one level), delegation record via `channel`, brief saved in `briefs/<task>.md` and sent on the channel, task assigned and moved to doing. Route `POST /api/tasks/handoff` (`src/server/handoff-route.ts`, human source, write checks) calls `requestAction`. Tests: `test/handoff.test.ts` |
