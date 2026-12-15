# Run log, phase 3: actions and the hand-off to a lead

One line per task taken by the unattended cloud run `orders` (board brief of 15/12/2026). State: merged, open (with the reason) or waits for the board or another run.

The run takes its rows with `node scripts/tasks.mjs next --run orders`. It follows [P3-004](P3-004-actions.md), [P3-003](P3-003-delegation.md) and the answers in [BOARD_QUESTIONS_P3.md](BOARD_QUESTIONS_P3.md). Agent sessions start only in their official interactive mode (AGENTS.md rule 4). The policy engine (P2-032) belongs to the run `policy`; this run only calls it.

| Task | PR | State | Result |
|---|---|---|---|
| P3-039 | (this PR) | open | `src/core/actions.ts`: the envelope `{ kind, target, params, source }`, the closed list of eight kinds and a pure parameter check per kind (unknown fields, oversize text, bad task ids, relative lock paths and a source with no id are refused). Tests: `test/actions.test.ts` |
