# Run log: around the policy engine (phase 2, run `policy-2`)

One line per task of the unattended run of 15/12/2026. Rows: see `policy-2` in [tasks/runs.md](../../tasks/runs.md). Questions for the board: [BOARD_QUESTIONS_P2.md](BOARD_QUESTIONS_P2.md).

| Task | Result | PR | Evidence or reason |
|---|---|---|---|
| P2-118 | done | #429 | Design note [P2-118-answer-proof.md](P2-118-answer-proof.md); Q1 answered by the standing answer; build rows P2-119 and P2-122 added |
| P2-119 | done | #464 | `src/sensors/answer-mac.mjs`; `decide.mjs` obeys only a matching mac and logs `decision.refused`; the server signs answers and makes a new key at start; `test/decide.test.ts` and `test/decisions-answer.test.ts` pass |
| P2-023 | done | #524 | `src/core/decision-risk.ts` adds the engine level to `/api/decisions` and the live stream; `ui/src/components/RiskMark.tsx`; `test/decision-risk.test.ts`; checked in `zenarch demo` (English light 1280 px, Arabic dark 390 px, reduced motion) |
| P2-112 | done | [TO COMPLETE] | `src/core/deny-store.ts`, `src/server/deny-route.ts` (`/api/policy/deny`); `test/deny-store.test.ts` (5 tests: human only, audited without the text, refused by the engine in both modes). Seen: `policy-settings.mjs` reads a damaged `deny.json` as an empty list, which widens; reported to the run `policy` in the PR |
