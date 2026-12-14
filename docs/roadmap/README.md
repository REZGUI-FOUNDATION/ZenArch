# ZenArch detailed roadmap

Three levels, from far to near:

| Level | File | Says | Changes |
|---|---|---|---|
| Phases | [ROADMAP.md](../../ROADMAP.md) | Where ZenArch goes: the phases, their focus and exit conditions | Rarely, by the maintainers |
| Milestones | `docs/roadmap/` (here) | What each phase delivers, piece by piece: what you get, when it counts as done, where it stands | When a milestone moves |
| Tasks | [tasks/](../../tasks/README.md) | One pull request each, with its status; `node scripts/tasks.mjs next` picks the next one | Every pull request |

A developer or an AI agent reads a phase file here to understand the plan, then takes a task from the task board.

## Files

- [phase-2.md](phase-2.md): Decision room (current phase, 0.2.0)

## Milestone rows

`| ID | Milestone | What you get | Done when | Status | Tasks |`

- **ID**: `M<phase>-<letter>`, for example `M2-C`. The letter matches the section of the phase's task file. Never reused.
- **What you get**: the result for the user, in plain words.
- **Done when**: a check anyone can run or see.
- **Tasks**: the task IDs, as a range (`P2-001 to P2-012`), a list (`P3-001, P3-004`) or `-`.
- **Status**: the task statuses (✅ `done`, 🔨 `doing`, 🟢 `ready`, 🎨 `design`, ⛔ `blocked`, 🙋 `board`) plus ⏳ `later` for a milestone with no tasks yet.

## The status is derived, never guessed

When a milestone has tasks, its status follows from them, in this order:

1. every task done: ✅ `done`
2. at least one task done or doing: 🔨 `doing`
3. at least one ready: 🟢 `ready`
4. at least one waiting for the maintainers: 🙋 `board`
5. at least one blocked: ⛔ `blocked`
6. otherwise: 🎨 `design`

`node scripts/tasks.mjs check` (part of `npm test`) fails when a written status differs from the derived one. So a pull request that changes a task row also updates its milestone, and this roadmap cannot drift from the work. `node scripts/tasks.mjs milestones` prints each milestone with its done count (rule 11: numbers only from the script).
