# Runs in progress

One row per unattended run (since 15/12/2026). How it works: [README.md](README.md). A run takes only its own rows, in the order its brief gives. A run with nothing left to build ends with its report.

| Key | Run | Branch or log | Rows |
|---|---|---|---|
| `phase-3` | Phase 3; rows that need the policy engine (P2-032) come last | `claude/wizardly-franklin-25fepv` | P3-010 to P3-068 |
| `phase-4-5` | Phases 4 and 5 | `claude/busy-ptolemy-1v10gx` | P4-010 to P4-034, P4-036 to P4-040, P4-042 to P4-060, P5-010 to P5-043, P5-046 |
| `policy` | Policy engine and emergency stop | `docs/design/RUN_LOG_P2_POLICY.md` | P2-021 to P2-023, P2-032, P2-034 to P2-039, P2-110 to P2-116, P2-118, P2-051 to P2-054, P4-035, P4-041, P5-044, P5-045, P5-047 |
| `needs-you` | Network map, Needs-you, alerts, lead, Daily Review | `docs/design/RUN_LOG_P2_UI.md` | P1-083, P1-084, P1-086, P2-041 to P2-044, P2-061, P2-062, P2-064, P2-065, P2-072, P2-081 to P2-083, P2-091 to P2-094 |

A fifth run writes the task files of phases 6 to 10 and the design notes of phase 6. It takes no row of the phases above.

**Questions these runs write** (`docs/design/BOARD_QUESTIONS_*.md`): the board answered them in advance on 15/12/2026: take the recommendation. Write it on the `Your answer:` line as `A. ... (board 15/12/2026, by its standing answer)`, set the rows that waited to `ready`, and go on. This includes the question of P2-118 ([#331](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/331)): once its design note is merged, build the recommended option. It does not include publishing (npm, releases), spending money, sending user data off the PC, loosening a hard rule of AGENTS.md, or a live check on a real PC: those rows stay with the board.
