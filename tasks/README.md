# ZenArch task board

The public list of every task, phase by phase. [ROADMAP.md](../ROADMAP.md) says **what** each phase delivers; these files say **which small tasks** get it there and where each one stands. Any developer or AI agent can pick the next task from here without asking anyone, and everybody stays in step.

- One file per phase: [phase-1.md](phase-1.md) (0.1.0 release and leftovers), [phase-2.md](phase-2.md) (Decision room), [phase-3.md](phase-3.md) (Orders and tasks), [phase-4.md](phase-4.md) (Hardening) [phase-5.md](phase-5.md) (Wider command), and after 1.0 [phase-6.md](phase-6.md) (Field communications), [phase-7.md](phase-7.md) (Chain of command and orchestra), [phase-8.md](phase-8.md) (Headquarters and marketplace), [phase-9.md](phase-9.md) (Life, business and the physical world) and [phase-10.md](phase-10.md) (Scale). Every phase of ROADMAP.md now has its file.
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

## Runs: who builds what
[runs.md](runs.md) says which unattended run owns which rows, so two agents never build the same task.
- An agent of a run takes its next task with `node scripts/tasks.mjs next --run <key>`, and nothing else.
- Everyone else uses `node scripts/tasks.mjs next`: it prints only rows that belong to no run.
- `node scripts/tasks.mjs runs` shows what each run has done and has left. `check` fails when a row that is not done belongs to two runs, or sits in the file of another phase.
- When a run ends, delete its row in [runs.md](runs.md); its open rows become free.

## How to take a task (people and agents)

1. Run `node scripts/tasks.mjs next` (add `--lane day` if you can test on a real PC). It prints the first `ready` task, in phase order, whose Needs are all done.
2. Check that no open PR already has that ID in its title (`gh pr list --search "P2-014"`). If one does, take the next ready task.
3. Open your PR with the ID in its title, for example `feat: emergency stop route [P2-031]`. That claims it. In the same PR set the row to `doing`; if you merge it in that PR, set it to `done`.
4. If you find a bug or a missing step, add a row (type `bug` or the right type) at the end of its section, in the same PR or a small docs PR.
5. A task that turns out bigger than one PR: set it to `design`, write the split in its issue, and add the parts as new rows.

`node scripts/tasks.mjs check` validates every row and runs in `npm test`.
