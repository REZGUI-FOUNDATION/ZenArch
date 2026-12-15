# Run log: policy engine and emergency stop (phase 2)

One line per task of the unattended run of 15/12/2026. Plan: the policy engine rows of [tasks/phase-2.md](../../tasks/phase-2.md), then the emergency stop, then the rows of phases 4 and 5 that waited for the engine. Contract: [P2-030-policy-engine.md](P2-030-policy-engine.md). Questions for the board: [BOARD_QUESTIONS_P2.md](BOARD_QUESTIONS_P2.md).

| Task | Result | PR | Evidence or reason |
|---|---|---|---|
| P2-021 | done | #390 | `src/sensors/risk.mjs`, `test/risk.test.ts` (7 tests pass) |
| P2-111 | done | #411 | `src/sensors/shell.mjs`, `shell-risk.mjs`, `test/shell-risk.test.ts` (12 tests pass) |
| P2-032 | done | #436 | `src/sensors/policy-engine.mjs`, `deny-list.mjs`, `autonomy-rules.mjs` (moved from `src/core/autonomy.ts`, which re-exports it); `test/policy-engine.test.ts` (11 tests pass) |
| P2-034 | done | #446 | `src/sensors/policy-settings.mjs` (mode and settings as the hook reads them), `src/core/policy-store.ts` (human only, audited); `test/policy-settings.test.ts` (4 tests pass) |
| P2-037 | done | #461 | `src/sensors/policy-inbox.mjs` (hook side, no command text), `src/core/policy-audit.ts` (server moves lines to the audit log every 2 s); `test/policy-audit.test.ts` (3 tests pass) |
| P2-110 | done | #475 | `src/sensors/policy.mjs` (PreToolUse, prints only deny or ask, fails closed), `test/policy-hook.test.ts` (6 tests pass); `node scripts/bench-hook.mjs policy`: median 46 ms, p95 54 ms in the cloud container (limit 150 ms). Live check: P2-117 |
| P2-036 | done | #483 | `src/sensors/decide.mjs` `engineAnswer`: allow when the engine allows, deny when it refuses, else the card; `test/decide-engine.test.ts` (4 tests pass) |
| P2-035 | done | #488 | `test/deny-list.test.ts`: 48 cases of D1 to D5, each refused in normal and godmode, with and without loose autonomy rules (49 tests pass) |
| P2-022 | done | #496 | `test/fixtures/policy/classify.json` (44 cases), `test/classify-fixtures.test.ts` (45 tests pass) |
| P2-115 | done | #505 | `src/core/policy-watch.ts` (watch start once, counts per rule from the audit), `/api/policy` (GET, confirmed turn-on), the Policy card in Settings; `test/policy-watch.test.ts` (3 tests pass). UI checked by typecheck only [TO VERIFY] |
| P2-116 | done | #519 | `src/adapters/claude-code/setup-policy.ts`, `zenarch setup --policy` (opt-in; plain setup never adds it); `test/setup-policy.test.ts` (4 tests pass). Windows rule paths [TO VERIFY] in P2-117 |
| P2-051 | done | [TO COMPLETE] | `src/core/halt.ts` (`control/halt.json`, denies pending, engine rule `halt`), `src/server/halt-route.ts`; `test/halt.test.ts` (5 tests pass) |
