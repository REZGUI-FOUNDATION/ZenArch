# Phases 3 to 5 (coarse)

The big pieces of the next phases, from [ROADMAP.md](../ROADMAP.md). Each one is split into one-PR tasks, in its own phase file, before its phase starts. Rules and columns: [README.md](README.md).

## Phase 3: Orders and tasks

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P3-001 | Tasks tab: Kanban and recurring tasks with a calendar | design | 🎨 design | any | - | - |
| P3-002 | Agent register, heartbeat and queue | design | 🎨 design | any | - | - |
| P3-003 | One-level delegation that returns a summary and a Markdown report | design | 🎨 design | any | - | - |
| P3-004 | CLI and MCP actions through the policy engine | design | 🎨 design | any | - | - |
| P3-005 | Resource locks: no two agents on one file | design | 🎨 design | any | - | - |
| P3-006 | The human as an executor inside a task | design | 🎨 design | any | - | - |
| P3-007 | Control state kept apart from the rebuildable index | design | 🎨 design | any | - | - |
| P3-008 | Receipts with effect and undo; "done" refused without evidence | design | 🎨 design | any | - | - |
| P3-009 | Default cap on concurrent delegated leads, measured on a dual-core 8 GB laptop | research | 🎨 design | day | - | - |

## Phase 4: Hardening

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P4-001 | Third-party plugins in a separate process under Node's permission model | design | 🎨 design | any | - | - |
| P4-002 | Plugin check: security, license, sha256 manifest, pinned versions, one-command rollback | design | 🎨 design | any | - | - |
| P4-003 | Audit verification command and a tampered-line test | design | 🎨 design | any | - | - |
| P4-004 | Sensitivity levels enforced before any send | design | 🎨 design | any | - | - |
| P4-005 | Autonomy per agent, project and kind of action | design | 🎨 design | any | - | - |
| P4-006 | Budgets and the post-write secret check | design | 🎨 design | any | - | - |
| P4-007 | Backup, restore and "forget this" | design | 🎨 design | any | - | - |
| P4-008 | Chaos and recovery tests: network cut, killed session, corrupt index | design | 🎨 design | any | - | - |
| P4-009 | Security review with no critical or high finding | test | 🎨 design | board | - | - |

## Phase 5: Wider command

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P5-001 | A second orchestrator adapter | design | 🎨 design | any | - | - |
| P5-002 | A generic ACP adapter for more interactive agent CLIs | design | 🎨 design | any | - | - |
| P5-003 | stdio, HTTP and REST bridges; connection screen and `/connect` gateway with heartbeats | design | 🎨 design | any | - | - |
| P5-004 | Cost per agent | design | 🎨 design | any | - | - |
| P5-005 | Install in two commands on clean Windows, macOS and Linux in CI | design | 🎨 design | any | - | - |
| P5-006 | Adapter template with sample events and tests | design | 🎨 design | any | - | - |
| P5-007 | The ZenArch acceptance suite (multi-step task, resume after a cut, refusals, injection) | design | 🎨 design | any | - | - |
