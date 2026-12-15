# Phase 5: Wider command (then 1.0)

**State:** designed 15/12/2026 (notes `docs/design/P5-*`); rows split in tasks/phase-5.md. **Release:** 0.5.0, then 1.0 when every exit condition of phases 1 to 5 still passes. **Tasks:** [tasks/phase-5.md](../../tasks/phase-5.md). Levels and statuses: [README.md](README.md).

## Goal
Four agents of different kinds run from the same screen, a developer adds a new tool in under an hour, and anyone installs ZenArch in two commands.

## In this phase
- A second orchestrator adapter, a generic ACP adapter, stdio, HTTP and REST bridges, a `/connect` gateway.
- Cost per agent, a two-command install, an adapter template, the acceptance suite.

## Milestones

| ID | Milestone | What you get | Done when | Status | Tasks |
|---|---|---|---|---|---|
| M5-A | Second orchestrator | Another agent company next to Paperclip | Its agents show with status in a test | 🔨 doing | P5-001, P5-021 to P5-025 |
| M5-B | Generic ACP adapter | More interactive agent CLIs without one adapter each | Two ACP tools show in a test [TO VERIFY] which ones | 🔨 doing | P5-002, P5-026 to P5-030 |
| M5-C | Bridges and `/connect` | stdio, HTTP and REST bridges, a connection screen, heartbeats | A bridged tool connects, reports and goes quiet in tests | 🔨 doing | P5-003, P5-010 to P5-016 |
| M5-D | Cost per agent | What each agent costs, honestly labelled | Every cell is a value, zero or "not recorded" with the reason | ✅ done | P5-004, P5-017 to P5-020 |
| M5-E | Two-command install | Install on a clean machine in two commands | Passes on clean Windows, macOS and Linux in CI | 🔨 doing | P5-005, P5-031 to P5-037 |
| M5-F | Adapter template | Sample events and tests for a new adapter | A volunteer adds a tool in under an hour [TO VERIFY] | 🔨 doing | P5-006, P5-038 to P5-041 |
| M5-G | Acceptance suite | Multi-step task, resume after a cut, refusals, injection | The suite passes in CI | 🔨 doing | P5-007, P5-042 to P5-047 |

## Exit conditions
From [ROADMAP.md](../../ROADMAP.md), phase 5: four agents from one screen for a week (M5-A to M5-C); two-command install on clean Windows, macOS and Linux in CI (M5-E); a tool added in under an hour from the template, by a volunteer trial (M5-F).
