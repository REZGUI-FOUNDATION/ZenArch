# ZenArch task board

The public list of every task, phase by phase. [ROADMAP.md](../ROADMAP.md) says **what** each phase delivers; these files say **which small tasks** get it there and where each one stands. Any developer or AI agent can pick the next task from here without asking anyone, and everybody stays in step.

- One file per phase: [phase-1.md](phase-1.md) (0.1.0 release and leftovers), [phase-2.md](phase-2.md) (Decision room), [phase-3.md](phase-3.md) (Orders and tasks), [phase-4.md](phase-4.md) (Hardening) and [phase-5.md](phase-5.md) (Wider command). A later phase gets its own `phase-<n>.md` the same way.
- A row lives only in the file of its phase. `later.md` is gone: if a merge brings it back, move your change to the row in the phase file and delete it.
- One task = one pull request under 200 changed lines (AGENTS.md size ladder). Anything bigger is split here first.
- The milestones above these tasks are in [docs/roadmap/](../docs/roadmap/README.md). A milestone's status is derived from its tasks, so a PR that changes a row may also change its milestone row; `check` says when.
- The table is the truth. Numbers about it come only from `node scripts/tasks.mjs stats` (rule 11).

## Columns

`| ID | Task | Type | Status | Lane | Needs | Link |`

- **ID**: `P<phase>-<number>`, for example `P2-014`. Never reused, never renumbered. New tasks take the next free number at the end of their section.
- **Type**: `feat` (new behaviour), `bug` (something broken), `docs`, `test`, `design` (a decision or a mockup before code), `chore` (tooling, upkeep), `research` (read and report, no product code).
- **Status**:

| Status | Meaning | Who sets it |
|---|---|---|
| ✅ `done` | Merged in `main` (or the decision is written down). | The PR that does it |
| 🔨 `doing` | Someone is on it: an open PR has the ID in its title. | The PR that starts it |
| 🟢 `ready` | Not started, clear enough to build now. | Anyone, when a task is clear |
| 🎨 `design` | Needs a design or a choice first: a mockup, a short proposal in the linked issue. | Anyone |
| ⛔ `blocked` | A problem stops it: another task, a bug, a missing fact. The Link says what. | Anyone |
| 🙋 `board` | Waits for the maintainers: a decision, a live check on a real PC, or a publish step. | Anyone |

- **Lane**: who can do it. `any` = anyone, including an unattended agent such as the night run. `day` = needs a real PC, a live agent session or a person looking at a screen. `board` = only the maintainers.
- **Needs**: IDs that must be `done` first (`-` if none).
- **Link**: the issue or PR, if any.

## Runs in progress (since 15/12/2026)

Five unattended runs share the board. Each takes only its own rows, in this order. A run with nothing left to build ends with its report; it does not take rows of another run.

| Run | Branch or log | Rows |
|---|---|---|
| Phase 3 | `claude/wizardly-franklin-25fepv` | All of [phase-3.md](phase-3.md) in lane `any`. Rows that need the policy engine (P2-032) come last |
| Phases 4 and 5 | `claude/busy-ptolemy-1v10gx` | P4-015, P4-019, P4-031, P4-036, P4-042, P5-012, P5-022 to P5-025, P5-029, P5-030, P5-035 to P5-037 |
| Policy engine and emergency stop | `docs/design/RUN_LOG_P2_POLICY.md` | P2-021 to P2-023, P2-032, P2-034 to P2-039, P2-110 to P2-116, P2-118, P2-051 to P2-054, then P4-035, P4-041, P5-044, P5-045, P5-047 |
| Needs-you, alerts, lead, Daily Review | `docs/design/RUN_LOG_P2_UI.md` | P1-083, P1-084, P1-086, P2-041 to P2-044, P2-061, P2-062, P2-064, P2-065, P2-072, P2-081 to P2-083, P2-091 to P2-094 |
| Task files | - | The task files of phases 6 to 10, then the design notes of phase 6 |

**Questions these runs write** (`docs/design/BOARD_QUESTIONS_*.md`): the board answered them in advance on 15/12/2026: take the recommendation. Write it on the `Your answer:` line as `A. ... (board 15/12/2026, by its standing answer)`, set the rows that waited to `ready`, and go on. This includes the question of P2-118 ([#331](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/331)): once its design note is merged, build the recommended option. It does not include publishing (npm, releases), spending money, sending user data off the PC, loosening a hard rule of AGENTS.md, or a live check on a real PC: those rows stay with the board.

The nightly run takes what `node scripts/tasks.mjs next` prints, after checking that no open PR and no run above has the row. When a run ends, its row here goes.

## How to take a task (people and agents)

1. Run `node scripts/tasks.mjs next` (add `--lane day` if you can test on a real PC). It prints the first `ready` task, in phase order, whose Needs are all done.
2. Check that no open PR already has that ID in its title (`gh pr list --search "P2-014"`). If one does, take the next ready task.
3. Open your PR with the ID in its title, for example `feat: emergency stop route [P2-031]`. That claims it. In the same PR set the row to `doing`; if you merge it in that PR, set it to `done`.
4. If you find a bug or a missing step, add a row (type `bug` or the right type) at the end of its section, in the same PR or a small docs PR.
5. A task that turns out bigger than one PR: set it to `design`, write the split in its issue, and add the parts as new rows.

`node scripts/tasks.mjs check` validates every row and runs in `npm test`.
