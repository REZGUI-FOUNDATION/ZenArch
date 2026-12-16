# Runs in progress

One row per unattended run (since 15/12/2026). How it works: [README.md](README.md). A run takes only its own rows, in the order its brief gives. A run with nothing left to build ends with its report.

**Phases 1 to 6 go on (the board, 16/12/2026).** The order: the open build rows of phases 1 to 5, then phase 6, then the clean-up rows P6-082 to P6-087. The run `desk` (worked from the maintainer's PC) holds the rows of phases 1 to 5, the run `phase-6` holds phase 6 and the clean-up rows, and `alerts` finishes P2-121; they work at the same time. The runs `policy`, `policy-2`, `needs-you` and `lead-review` ended: their open rows moved to `desk`, so a session of one of them that comes back builds nothing and stops. Phases 7 to 10 stay paused: no new row and no new pull request. This holds over every other line of this file until the board changes this paragraph.

| Key | Run | Branch or log | Rows |
|---|---|---|---|
| `orders` | Phase 3: actions and the hand-off to a lead; P3-039 first, the rest after P2-032 | `docs/design/RUN_LOG_P3_ORDERS.md` | P3-032 to P3-036, P3-038 to P3-044, P3-054 |
| `phase-4-5` | Phases 4 and 5 | `claude/busy-ptolemy-1v10gx` | P4-010 to P4-034, P4-036 to P4-040, P4-042 to P4-060, P5-010 to P5-043, P5-046, P5-048 to P5-050 |
| `alerts` | Attention manager, then the open security findings #332 and #333 | `docs/design/RUN_LOG_P2_ALERTS.md` | P2-091 to P2-094, P2-120, P2-121 |
| `desk` | The build rows left in phases 1 to 5 | the pull requests themselves | P1-102 to P1-105, P2-038, P2-039, P2-052 to P2-054, P2-122, P4-035, P4-041, P5-044, P5-045, P5-047 |
| `phase-6` | Phase 6, then its clean-up rows | `docs/design/RUN_LOG_P6.md` | P6-001 to P6-087 |
| `phase-7` | Phase 7 | `docs/design/RUN_LOG_P7.md` | P7-001 to P7-081 |
| `phase-8` | Phase 8 | `docs/design/RUN_LOG_P8.md` | P8-001 to P8-081 |
| `phase-9-10` | Phases 9 and 10; the exit test and release rows stay with the board | `docs/design/RUN_LOG_P9_P10.md` | P9-001 to P9-075, P10-001 to P10-066 |

**Phases 6 to 10** (the board, 15/12/2026: go on through phase 10)
- The run on `claude/jolly-lamport-34rn8h` writes the task files of phases 8, 9 and 10, and nothing else. The design rows of phase 6 moved to the run `phase-6`.
- Two more runs, `phase-8` (log `RUN_LOG_P8.md`) and `phase-9-10` (log `RUN_LOG_P9_P10.md`), start on 15/12/2026. Each adds its row to the table above in its first pull request, once the task file of its phase is on `main`.
- Design rows first, then the build rows whose Needs are done. A row that waits for another run is left alone: never build another run's row to unblock yours.
- Building ahead releases nothing. The exit conditions, the weeks of use and the releases stay with the board, and every part of these phases is off until the user turns it on.

**When a run may merge.** All required checks passed and no other check failed. A macOS job that is still queued is not waited for: it is not a required check, and its runners can stay queued for a long time. Say in the pull request which jobs were still queued. macOS, the packed package and the installers run in `platforms.yml` every three hours on `main`: read its last result at the start of each task (`gh run list --workflow platforms.yml --limit 1`); a failure is fixed first by the run that caused it. Push once per pull request when you can: every push runs the checks again.

**Shared files.** A run changes only its own rows in `tasks/`, its own phase in `docs/roadmap/`, and its own questions. Merge `main` before each pull request and keep both sides of a conflict. A core file that another open pull request is changing is left until that one is merged.

**Questions these runs write** (`docs/design/BOARD_QUESTIONS_*.md`): the board answered them in advance on 15/12/2026: take the recommendation. Write it on the `Your answer:` line as `A. ... (board 15/12/2026, by its standing answer)`, set the rows that waited to `ready`, and go on. This includes the question of P2-118 ([#331](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/331)): once its design note is merged, build the recommended option. It does not include publishing (npm, releases), spending money, sending user data off the PC, loosening a hard rule of AGENTS.md, or a live check on a real PC: those rows stay with the board. The board answered Q2, Q3 and Q5 of phase 6 itself on 15/12/2026 (A each): P6-007, P6-023 and P6-043 may be built once their design rows are done.
