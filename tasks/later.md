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
| P4-001 | Third-party plugins in a separate process under Node's permission model | design | ✅ done | any | - | [design](../docs/design/P4-001-plugin-isolation.md) |
| P4-002 | Plugin check: security, license, sha256 manifest, pinned versions, one-command rollback | design | ✅ done | any | - | [design](../docs/design/P4-002-plugin-check.md) |
| P4-003 | Audit verification command and a tampered-line test | design | ✅ done | any | - | [design](../docs/design/P4-003-audit-verify.md) |
| P4-004 | Sensitivity levels enforced before any send | design | ✅ done | any | - | [design](../docs/design/P4-004-sensitivity.md) |
| P4-005 | Autonomy per agent, project and kind of action | design | ✅ done | any | - | [design](../docs/design/P4-005-autonomy.md) |
| P4-006 | Budgets and the post-write secret check | design | 🎨 design | any | - | - |
| P4-007 | Backup, restore and "forget this" | design | 🎨 design | any | - | - |
| P4-008 | Chaos and recovery tests: network cut, killed session, corrupt index | design | 🎨 design | any | - | - |
| P4-009 | Security review with no critical or high finding | test | 🎨 design | board | - | - |
| P4-010 | Core: Node permission flags from a plugin manifest and its two folders (pure) | feat | 🟢 ready | any | P4-001 | - |
| P4-011 | Core: child shim for an isolated plugin: `on`, `emit`, `onDispose` over IPC; refuses `provides` and `requires` | feat | 🟢 ready | any | P4-010 | - |
| P4-012 | Core: plugin host: fork with the flags, memory cap and a short env; relay through the bus; dispose, then kill | feat | 🟢 ready | any | P4-011 | - |
| P4-013 | Core: `crashed` plugin state, at most 3 restarts with a growing wait, audited | feat | 🟢 ready | any | P4-012 | - |
| P4-014 | Test: an undeclared plugin write is refused, a declared one works (milestone M4-A) | test | 🟢 ready | any | P4-012 | - |
| P4-015 | Loader: which plugins run isolated by default (board question Q1) | feat | 🙋 board | any | P4-012 | [Q1](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-016 | Docs: plugin isolation, what it stops and what it does not | docs | 🟢 ready | any | P4-012 | - |
| P4-017 | Core: tree hash of a plugin folder (pure; symlinks refused) | feat | 🟢 ready | any | P4-002 | - |
| P4-018 | Core: plugin check report: manifest, pinned versions, install scripts, secrets, permissions | feat | 🟢 ready | any | P4-017 | - |
| P4-019 | Plugin check: allowed licenses (board question Q2) | feat | 🙋 board | any | P4-018 | [Q2](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-020 | Core: plugin lock file and `zenarch plugins check` / `accept`, audited | feat | 🟢 ready | any | P4-018 | - |
| P4-021 | Loader: refuse a plugin whose tree hash differs from its lock line (milestone M4-B) | feat | 🟢 ready | any | P4-020 | - |
| P4-022 | `zenarch plugins rollback`: one previous copy kept per plugin | feat | 🟢 ready | any | P4-020 | - |
| P4-023 | Docs: the plugin check, accept and rollback | docs | 🟢 ready | any | P4-021 | - |
| P4-024 | CLI: `zenarch audit verify` (count and head, or the first broken day file and line; `--json`; exit 0, 1 or 2) | feat | 🟢 ready | any | P4-003 | - |
| P4-025 | Test: an edited, deleted, swapped or torn audit line is detected through the command (milestone M4-C) | test | 🟢 ready | any | P4-024 | - |
| P4-026 | `zenarch audit verify --head <seq>:<hash>`: detect lines cut from the end | feat | 🟢 ready | any | P4-024 | - |
| P4-027 | Docs: `docs/audit.md`, what the chain proves and what it does not | docs | 🟢 ready | any | P4-026 | - |
| P4-028 | Core: sensitivity labels S0 to S3 and the pure send gate (level against the destination's ceiling) | feat | 🟢 ready | any | P4-004 | - |
| P4-029 | Core: labels from rules: a secret-scanner hit is S3, uploads and file contents S2 | feat | 🟢 ready | any | P4-028 | - |
| P4-030 | Local model chat through the gate: a held item is replaced and audited (milestone M4-D) | feat | 🟢 ready | any | P4-029 | - |
| P4-031 | Default ceilings for S2 data per destination (board question Q3) | feat | 🙋 board | any | P4-028 | [Q3](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-032 | MCP tools and the chat channel through the gate | feat | 🟢 ready | any | P4-030 | - |
| P4-033 | Core: autonomy rules and their pure resolution (most specific wins, strictest on a tie, fixed floors) | feat | 🟢 ready | any | P4-005 | - |
| P4-034 | Core: autonomy rules in the control state; a change from any source but the human is refused and audited (milestone M4-E) | feat | 🟢 ready | any | P4-033 | - |
| P4-035 | Policy engine reads the autonomy rule of each request | feat | 🟢 ready | any | P4-034, P2-032 | - |
| P4-036 | Default autonomy table (board question Q4) | feat | 🙋 board | any | P4-034 | [Q4](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-037 | Server: autonomy rules read route and confirmed write route | feat | 🟢 ready | any | P4-034 | - |
| P4-038 | Docs: autonomy per agent, project and kind of action | docs | 🟢 ready | any | P4-034 | - |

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
