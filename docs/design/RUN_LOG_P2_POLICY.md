# Run log: policy engine and emergency stop (phase 2)

One line per task of the unattended run of 15/12/2026. Plan: the policy engine rows of [tasks/phase-2.md](../../tasks/phase-2.md), then the emergency stop, then the rows of phases 4 and 5 that waited for the engine. Contract: [P2-030-policy-engine.md](P2-030-policy-engine.md). Questions for the board: [BOARD_QUESTIONS_P2.md](BOARD_QUESTIONS_P2.md).

| Task | Result | PR | Evidence or reason |
|---|---|---|---|
| P2-021 | done | #390 | `src/sensors/risk.mjs`, `test/risk.test.ts` (7 tests pass) |
| P2-111 | done | [TO COMPLETE] | `src/sensors/shell.mjs`, `shell-risk.mjs`, `test/shell-risk.test.ts` (12 tests pass) |
