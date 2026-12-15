# Run log: around the policy engine (phase 2, run `policy-2`)

One line per task of the unattended run of 15/12/2026. Rows: see `policy-2` in [tasks/runs.md](../../tasks/runs.md). Questions for the board: [BOARD_QUESTIONS_P2.md](BOARD_QUESTIONS_P2.md).

| Task | Result | PR | Evidence or reason |
|---|---|---|---|
| P2-118 | done | #429 | Design note [P2-118-answer-proof.md](P2-118-answer-proof.md); Q1 answered by the standing answer; build rows P2-119 and P2-122 added |
| P2-119 | done | #464 | `src/sensors/answer-mac.mjs`; `decide.mjs` obeys only a matching mac and logs `decision.refused`; the server signs answers and makes a new key at start; `test/decide.test.ts` and `test/decisions-answer.test.ts` pass |
| P2-023 | done | #524 | `src/core/decision-risk.ts` adds the engine level to `/api/decisions` and the live stream; `ui/src/components/RiskMark.tsx`; `test/decision-risk.test.ts`; checked in `zenarch demo` (English light 1280 px, Arabic dark 390 px, reduced motion) |
| P2-112 | done | #528 | `src/core/deny-store.ts`, `src/server/deny-route.ts` (`/api/policy/deny`); `test/deny-store.test.ts` (5 tests: human only, audited without the text, refused by the engine in both modes). A damaged `deny.json` was checked: every caller handles it (ask, card or refuse), so it never widens |
| P2-113 | done | #561 | `src/core/approvals-store.ts`; `always: true` on `/api/decisions/answer`; the card button; `test/approvals-store.test.ts` (5 tests); checked in `zenarch demo` (English light, Arabic dark 390 px). Approvals store `project` as the last part of the session folder, as `policy.mjs` passes it |
| P2-114 | done | [TO COMPLETE] | `/api/policy/approvals` and Settings "Never allow" and "Always allowed" lists; `test/policy-lists.test.ts` (2 tests); demo checked in English light 1280 px and Arabic dark 390 px, reduced motion, 0 page errors |
