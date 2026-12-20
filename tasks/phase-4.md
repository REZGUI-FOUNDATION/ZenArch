# Phase 4: Hardening

The tasks of phase 4, one pull request each. What the phase delivers and its milestones: [docs/roadmap/phase-4.md](../docs/roadmap/phase-4.md). Rules and columns: [README.md](README.md).

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P4-001 | Third-party plugins in a separate process under Node's permission model | design | ✅ done | any | - | [design](../docs/design/P4-001-plugin-isolation.md) |
| P4-002 | Plugin check: security, license, sha256 manifest, pinned versions, one-command rollback | design | ✅ done | any | - | [design](../docs/design/P4-002-plugin-check.md) |
| P4-003 | Audit verification command and a tampered-line test | design | ✅ done | any | - | [design](../docs/design/P4-003-audit-verify.md) |
| P4-004 | Sensitivity levels enforced before any send | design | ✅ done | any | - | [design](../docs/design/P4-004-sensitivity.md) |
| P4-005 | Autonomy per agent, project and kind of action | design | ✅ done | any | - | [design](../docs/design/P4-005-autonomy.md) |
| P4-006 | Budgets and the post-write secret check | design | ✅ done | any | - | [design](../docs/design/P4-006-budgets-secret-check.md) |
| P4-007 | Backup, restore and "forget this" | design | ✅ done | any | - | [design](../docs/design/P4-007-backup-forget.md) |
| P4-008 | Chaos and recovery tests: network cut, killed session, corrupt index | design | ✅ done | any | - | [design](../docs/design/P4-008-chaos.md) |
| P4-009 | Security review with no critical or high finding | test | ✅ done | board | - | [design](../docs/design/P4-009-security-review.md) |
| P4-010 | Core: Node permission flags from a plugin manifest and its two folders (pure) | feat | ✅ done | any | P4-001 | - |
| P4-011 | Core: child shim for an isolated plugin: `on`, `emit`, `onDispose` over IPC; refuses `provides` and `requires` | feat | ✅ done | any | P4-010 | - |
| P4-012 | Core: plugin host: fork with the flags, memory cap and a short env; relay through the bus; dispose, then kill | feat | ✅ done | any | P4-011 | - |
| P4-013 | Core: `crashed` plugin state, at most 3 restarts with a growing wait, audited | feat | ✅ done | any | P4-012 | - |
| P4-014 | Test: an undeclared plugin write is refused, a declared one works (milestone M4-A) | test | ✅ done | any | P4-012 | - |
| P4-015 | Loader: third-party plugins run isolated by default, bundled plugins in the core's process (board 15/12/2026, Q1) | feat | ✅ done | any | P4-012 | [Q1](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-016 | Docs: plugin isolation, what it stops and what it does not | docs | ✅ done | any | P4-012 | - |
| P4-017 | Core: tree hash of a plugin folder (pure; symlinks refused) | feat | ✅ done | any | P4-002 | - |
| P4-018 | Core: plugin check report: manifest, pinned versions, install scripts, secrets, permissions | feat | ✅ done | any | P4-017 | - |
| P4-019 | Plugin check: warn on a license outside MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC and 0BSD; fail when it is missing (board 15/12/2026, Q2) | feat | ✅ done | any | P4-018 | [Q2](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-020 | Core: plugin lock file and `zenarch plugins check` / `accept`, audited | feat | ✅ done | any | P4-018 | - |
| P4-021 | Loader: refuse a plugin whose tree hash differs from its lock line (milestone M4-B) | feat | ✅ done | any | P4-020 | - |
| P4-022 | `zenarch plugins rollback`: one previous copy kept per plugin | feat | ✅ done | any | P4-020 | - |
| P4-023 | Docs: the plugin check, accept and rollback | docs | ✅ done | any | P4-021 | - |
| P4-024 | CLI: `zenarch audit verify` (count and head, or the first broken day file and line; `--json`; exit 0, 1 or 2) | feat | ✅ done | any | P4-003 | - |
| P4-025 | Test: an edited, deleted, swapped or torn audit line is detected through the command (milestone M4-C) | test | ✅ done | any | P4-024 | - |
| P4-026 | `zenarch audit verify --head <seq>:<hash>`: detect lines cut from the end | feat | ✅ done | any | P4-024 | - |
| P4-027 | Docs: `docs/audit.md`, what the chain proves and what it does not | docs | ✅ done | any | P4-026 | - |
| P4-028 | Core: sensitivity labels S0 to S3 and the pure send gate (level against the destination's ceiling) | feat | ✅ done | any | P4-004 | - |
| P4-029 | Core: labels from rules: a secret-scanner hit is S3, uploads and file contents S2 | feat | ✅ done | any | P4-028 | - |
| P4-030 | Local model chat through the gate: a held item is replaced and audited (milestone M4-D) | feat | ✅ done | any | P4-029 | - |
| P4-031 | Default ceilings: S2 data may go to the local model gateway and the user's own Claude Code session, held for every other destination (board 15/12/2026, Q3) | feat | ✅ done | any | P4-028 | [Q3](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-032 | MCP tools and the chat channel through the gate | feat | ✅ done | any | P4-030 | - |
| P4-033 | Core: autonomy rules and their pure resolution (most specific wins, strictest on a tie, fixed floors) | feat | ✅ done | any | P4-005 | - |
| P4-034 | Core: autonomy rules in the control state; a change from any source but the human is refused and audited (milestone M4-E) | feat | ✅ done | any | P4-033 | - |
| P4-035 | Policy engine reads the autonomy rule of each request | feat | ✅ done | any | P4-034, P2-032 | - |
| P4-036 | Default autonomy table (normal mode): read allowed, project edits allowed in trusted projects, everything else asks (board 15/12/2026, Q4) | feat | ✅ done | any | P4-034 | [Q4](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-037 | Server: autonomy rules read route and confirmed write route | feat | ✅ done | any | P4-034 | - |
| P4-038 | Docs: autonomy per agent, project and kind of action | docs | ✅ done | any | P4-034 | - |
| P4-039 | Core: budget rules and the pure over-budget check (warn, stop) | feat | ✅ done | any | P4-006 | - |
| P4-040 | Core: counters per session from the journal (tool calls, minutes) | feat | ✅ done | any | P4-039 | - |
| P4-041 | Policy engine denies the next request of a session over a stop budget, audited (milestone M4-F) | feat | ✅ done | any | P4-040, P2-032 | - |
| P4-042 | Default budgets: none; a warn-only line at 80 % of the 5-hour limit when the status line reports it (board 15/12/2026, Q5) | feat | ✅ done | any | P4-039 | [Q5](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-043 | Sensor: post-write secret check on file-writing tools, path and kinds only, never the secret | feat | ✅ done | any | P4-006 | - |
| P4-044 | A written secret shows in "needs you" (milestone M4-F) | feat | ✅ done | any | P4-043 | - |
| P4-045 | Docs: budgets and the post-write secret check | docs | ✅ done | any | P4-044 | - |
| P4-046 | Core: backup of the data home to a folder with a sha256 list, index left out | feat | ✅ done | any | P4-007 | - |
| P4-047 | Core: restore: check every hash, keep the current home aside, refuse while running (milestone M4-G) | feat | ✅ done | any | P4-046 | - |
| P4-048 | CLI: `zenarch backup` and `zenarch restore --yes` | feat | ✅ done | any | P4-047 | - |
| P4-049 | Core: forget a session: journal lines, uploads and decision files removed, index rebuilt, audited (milestone M4-G) | feat | ✅ done | any | P4-007 | - |
| P4-050 | CLI and server: "forget this session", confirmed by the human | feat | ✅ done | any | P4-049 | - |
| P4-051 | Docs: backup, restore and forget | docs | ✅ done | any | P4-050 | - |
| P4-052 | Test: a corrupt or deleted index is rebuilt from the journal | test | ✅ done | any | P4-008 | - |
| P4-053 | Test: a torn journal line is skipped and the next lines are read | test | ✅ done | any | P4-008 | - |
| P4-054 | Test: an agent company gateway cut mid-poll shows unreachable, then recovers | test | ✅ done | any | P4-008 | - |
| P4-055 | Test: a session killed without its end hook turns idle, never "working" forever | test | ✅ done | any | P4-008 | - |
| P4-056 | Test: force-stopping ZenArch leaves a launched agent tool running (milestone M4-H) | test | ✅ done | any | P4-008 | - |
| P4-057 | Docs: threat model of the core | docs | ✅ done | any | P4-009 | - |
| P4-058 | Internal review by checklist (server, files, sensors, plugins, dependencies); findings filed as issues | research | ✅ done | any | P4-057 | - |
| P4-059 | Outside security review with no critical or high finding, before 1.0 (not needed for 0.4.0) (board 15/12/2026, Q6) | test | 🙋 board | board | P4-058 | [Q6](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-060 | Server: each `secret.written` journal line becomes one audit entry (file name and kinds, never the secret) | feat | ✅ done | any | P4-044 | - |
| P4-062 | The hooks of real sessions read the trusted projects, as full folder paths only, and the human changes them at `/api/autonomy/trusted` (board 15/12/2026, Q4) | feat | ✅ done | any | P4-036, P4-037 | [Q4](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-063 | UI: the Trusted folders card in Settings: list, add and remove, with what trust allows and what still asks | feat | ✅ done | any | P4-062 | [Q4](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-061 | Cockpit: the human sets budgets: `GET` and `POST /api/budgets` (shared write checks, human only, not on the phone listener) and a Settings card to list, add and remove rules, English and Arabic | feat | ✅ done | any | P4-041 | [design](../docs/design/P4-006-budgets-secret-check.md) |
| P4-064 | A control document that is there but is not valid JSON is read as damaged, never as empty, and no save replaces it | bug | ✅ done | any | - | - |
| P4-065 | In a trusted folder, an edit to a file that another program runs or loads later (`.git`, `.claude`, `.mcp.json`, `.husky`, `.vscode`, `.envrc`) still asks | feat | ✅ done | any | P4-062, P4-063 | [Q4](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-066 | Flaky on Windows: the test "two processes appending at once" once failed with "audit entries must not go back in time" (CI run 50423590485, Node 26; it passed on re-run). Find the cause (the append lock or where the time is taken), fix it, keep the test | bug | ✅ done | any | - | [#841](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/841) |
