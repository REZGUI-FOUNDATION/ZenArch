# Phases 3 to 5 (coarse)

The big pieces of the next phases, from [ROADMAP.md](../ROADMAP.md). Each one is split into one-PR tasks, in its own phase file, before its phase starts. Rules and columns: [README.md](README.md).

## Phase 3: Orders and tasks

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P3-001 | Tasks tab: Kanban and recurring tasks with a calendar | design | ✅ done | any | - | [design](../docs/design/P3-001-tasks-tab.md) |
| P3-002 | Agent register, heartbeat and queue | design | ✅ done | any | - | [design](../docs/design/P3-002-agent-register.md) |
| P3-003 | One-level delegation that returns a summary and a Markdown report | design | ✅ done | any | - | [design](../docs/design/P3-003-delegation.md) |
| P3-004 | CLI and MCP actions through the policy engine | design | ✅ done | any | - | [design](../docs/design/P3-004-actions.md) |
| P3-005 | Resource locks: no two agents on one file | design | ✅ done | any | - | [design](../docs/design/P3-005-locks.md) |
| P3-006 | The human as an executor inside a task | design | ✅ done | any | - | [design](../docs/design/P3-006-human-executor.md) |
| P3-007 | Control state kept apart from the rebuildable index | design | ✅ done | any | - | [design](../docs/design/P3-007-control-state.md) |
| P3-008 | Receipts with effect and undo; "done" refused without evidence | design | ✅ done | any | - | [design](../docs/design/P3-008-receipts.md) |
| P3-009 | Default cap on concurrent delegated leads, measured on a dual-core 8 GB laptop | research | ✅ done | day | - | [design](../docs/design/P3-009-lead-cap.md) |
| P3-010 | Core: control store `src/core/control.ts`: `<home>/control/` owner-only; JSON documents with temp file + rename; JSONL record logs with seq, ts, source and op; a torn last line skipped and reported; fixed names only | feat | ✅ done | any | P3-007 | - |
| P3-011 | Test: deleting and rebuilding the index loses no control record (milestone M3-G) | test | ✅ done | any | P3-010 | - |
| P3-012 | Docs: `docs/control-state.md`, and ENTITY-MODEL section 7 marked built | docs | ✅ done | any | P3-011 | - |
| P3-013 | Core: task records in `control/tasks.jsonl` and their pure fold (create, edit, move, archive; seven statuses; source on each change) | feat | ✅ done | any | P3-010 | - |
| P3-014 | Core: recurrence rule (day, week or month at a local time; days 29 to 31 refused) and a pure `nextRun`, with daylight-saving tests | feat | ✅ done | any | P3-001 | - |
| P3-015 | Core: recurring scheduler: a minute tick creates each due task once, audited; runs missed while off are skipped and counted in one audit line | feat | ✅ done | any | P3-013, P3-014 | - |
| P3-016 | Test: a daily and a weekly task run 7 simulated days with a restart in the middle, no duplicate (milestone M3-A) | test | ✅ done | any | P3-015 | - |
| P3-017 | Scheduler: one catch-up run at start for a recurring task that missed runs while ZenArch was off, however many it missed (board 15/12/2026, Q2) | feat | 🟢 ready | any | P3-015 | [Q2](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-018 | Server: `/api/tasks` read route and write routes (create, edit, move, archive), same-origin JSON, every write audited | feat | ✅ done | any | P3-013 | - |
| P3-019 | UI: Tasks tab with the Kanban: six columns, cancelled hidden (board 15/12/2026, Q3) | feat | 🟢 ready | any | P3-018 | [Q3](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-020 | UI: calendar of recurring tasks: a Calendar switch at the top of the Tasks tab shows the month in place of the board (board 15/12/2026, Q3) | feat | 🟢 ready | any | P3-018, P3-014 | [Q3](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-021 | Live check: a recurring task runs 7 days on the board PC (milestone M3-A) | test | 🟢 ready | day | P3-016, P3-019 | - |
| P3-022 | Docs: `docs/tasks.md` (statuses, recurring rules, what the scheduler does and does not) | docs | ✅ done | any | P3-018 | - |
| P3-023 | Core: agent register, a pure merge of sessions and agent-company agents into one row list (id, kind, tool, project, name, last signal) | feat | ✅ done | any | P3-002 | - |
| P3-024 | Core: heartbeat state live, quiet or gone from the last signal (pure); test: an agent appears, goes quiet and comes back (milestone M3-B) | feat | ✅ done | any | P3-023 | - |
| P3-025 | Core: "may lead" marks in the control document `leads.json`, human source only, audited; no agent may lead before a mark (board 15/12/2026, Q4) | feat | 🟢 ready | any | P3-010, P3-023 | [Q4](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-026 | Core: queue per agent derived from the task fold (its ready tasks, oldest first) | feat | ✅ done | any | P3-013, P3-023 | - |
| P3-027 | Server and MCP: register read route and read tool `zenarch_agents` with heartbeat and queue length | feat | 🟢 ready | any | P3-024, P3-026 | - |
| P3-028 | UI: heartbeat dot and queue count on the Agents tab rows | feat | 🟢 ready | any | P3-027 | - |
| P3-029 | Docs: the agent register, heartbeat states and queues | docs | 🟢 ready | any | P3-027 | - |
| P3-030 | Core: the brief of a task (pure Markdown: goal quoted, folder, limits, evidence asked, report format, the rewrite-and-skills instruction of 14/12) | feat | ✅ done | any | P3-013 | - |
| P3-031 | Core: delegation records in `control/delegations.jsonl`; a delegation request from a lead source is refused and audited (one level) | feat | ✅ done | any | P3-010, P3-013 | - |
| P3-032 | Server: hand a task to a live lead session as a channel message, through the policy engine | feat | ⛔ blocked | any | P3-030, P3-031, P2-032 | Waits for the policy engine (P2-032) |
| P3-033 | Server: hand a task to a new session in a visible terminal (launch flow, brief as the first message), through the policy engine | feat | ⛔ blocked | any | P3-030, P3-031, P2-032 | Waits for the policy engine (P2-032) |
| P3-034 | MCP: `zenarch_report_task` in channel mode, accepted only from the assigned session; report saved in `reports/`, task to review | feat | ⛔ blocked | any | P3-031, P2-032 | Waits for the policy engine (P2-032) |
| P3-035 | MCP: `zenarch_ask_human`: the task waits, the question shows in Needs you, the answer goes back on the channel | feat | ⛔ blocked | any | P3-034 | Waits for P3-034 |
| P3-036 | Default hand-off: a new session in a visible terminal; a live marked session only when the human picks it (board 15/12/2026, Q5) | feat | 🟢 ready | any | P3-032, P3-033 | [Q5](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-037 | Live check: 5 real tasks from goal to report without another tool (milestone M3-C) | test | 🟢 ready | day | P3-034, P3-019 | - |
| P3-038 | Docs: `docs/delegation.md` (brief, hand-off, one level, report) | docs | 🟢 ready | any | P3-034 | - |
| P3-039 | Core: action envelope and the closed list of phase 3 action kinds, each with its pure parameter check | feat | 🟢 ready | any | P3-004 | - |
| P3-040 | Core: `requestAction`: parameters, then the bus, the policy engine and the audit log, then the core handler; refused actions write only their audit line | feat | ⛔ blocked | any | P3-039, P2-032 | Waits for the policy engine (P2-032) |
| P3-041 | CLI: `zenarch task add`, `move`, `list` as callers of `requestAction`, with the source `agent` (board 15/12/2026, Q6) | feat | 🟢 ready | any | P3-040 | [Q6](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-042 | MCP: write tools listed only in channel mode, each one a `requestAction` with the agent source | feat | ⛔ blocked | any | P3-040 | Waits for P3-040 |
| P3-043 | Test: an action the policy denies is refused and writes only its audit line (milestone M3-D) | test | ⛔ blocked | any | P3-040 | Waits for P3-040 |
| P3-044 | Docs: `docs/actions.md` (kinds, sources, the one path down) | docs | ⛔ blocked | any | P3-040 | Waits for P3-040 |
| P3-045 | Core: lock files `control/locks/<sha256>.json` taken with an exclusive create, a 10-minute lease, renewal and take-over of an expired lock (pure parts tested) | feat | ✅ done | any | P3-005, P3-010 | - |
| P3-046 | Sensor: `lock.mjs` PreToolUse hook on the file-edit tools: take or renew, or deny when another session holds the file; fails open; within the hook speed budget | feat | 🟢 ready | any | P3-045 | - |
| P3-047 | Test: a second session on a locked file is refused, then gets it after release or lease end (milestone M3-E) | test | 🟢 ready | any | P3-046 | - |
| P3-048 | Setup: `zenarch setup` installs the lock hook, on by default (board 15/12/2026, Q7) | feat | 🟢 ready | any | P3-046 | [Q7](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-049 | Server and UI: locks listed per session, and a human release, audited | feat | 🟢 ready | any | P3-045 | - |
| P3-050 | Docs: `docs/locks.md` (what is locked, lease, fail open) | docs | 🟢 ready | any | P3-047 | - |
| P3-051 | Core: human steps in the task log (open, done, declined with a note); an open step puts the task in waiting | feat | 🟢 ready | any | P3-006, P3-013 | - |
| P3-052 | Server: the human step answer route (done with a note, or can't do with a reason), human source only, audited | feat | 🟢 ready | any | P3-051 | - |
| P3-053 | Needs you lists open human steps; UI card "Your step" with Done and Can't do | feat | 🟢 ready | any | P3-052 | - |
| P3-054 | Delegation: after a human step the lead gets the note on the channel and the task goes on | feat | ⛔ blocked | any | P3-052, P3-034 | Waits for P3-034 |
| P3-055 | Test: a task waits for the human step and goes on after it; an agent-source close is refused (milestone M3-F) | test | 🟢 ready | any | P3-052 | - |
| P3-056 | Docs: the human as an executor | docs | 🟢 ready | any | P3-053 | - |
| P3-057 | Core: receipts in `control/receipts.jsonl` and their pure fold; the claim and the proof kept in separate fields | feat | 🟢 ready | any | P3-008, P3-010 | - |
| P3-058 | Core: proof from signals: the file edits and commands of the assigned session between hand-off and report, read from the journal | feat | 🟢 ready | any | P3-057, P3-031 | - |
| P3-059 | Core: the done gate: a move to done without a proof item is refused and audited (milestone M3-H) | feat | 🟢 ready | any | P3-057, P3-013 | - |
| P3-060 | Core: the undo line of each effect (file edits: the git command to show; other effects: none), shown, never run | feat | 🟢 ready | any | P3-057 | - |
| P3-061 | The human may close a task without evidence; the card keeps the label "closed by you, no evidence" (board 15/12/2026, Q8) | feat | 🟢 ready | any | P3-059 | [Q8](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-062 | UI: receipt panel: the claim, then the proof, then the effect and the undo | feat | 🟢 ready | any | P3-059, P3-060 | - |
| P3-063 | Docs: `docs/receipts.md` (claim and proof, the done gate, honest undo) | docs | 🟢 ready | any | P3-059 | - |
| P3-064 | Core: the lead cap in the control document `limits.json` (1 until board question Q9), human source only; the dispatcher keeps the rest queued | feat | 🟢 ready | any | P3-009, P3-010, P3-026 | - |
| P3-065 | Script: `scripts/measure-leads.mjs` prints memory and CPU of ZenArch and each interactive session, once a second | chore | 🟢 ready | any | P3-009 | - |
| P3-066 | Measure 1, 2 and 3 leads on a dual-core 8 GB laptop with the script | research | 🟢 ready | day | P3-065 | - |
| P3-067 | Default lead cap: the largest number in the measured table whose peak memory leaves at least 2 GB free (board 15/12/2026, Q9) | feat | 🟢 ready | any | P3-066, P3-064 | [Q9](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-068 | UI: Settings row for the lead cap | feat | 🟢 ready | any | P3-064 | - |

## Phase 4: Hardening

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
| P4-015 | Loader: third-party plugins run isolated by default, bundled plugins in the core's process (board 15/12/2026, Q1) | feat | 🟢 ready | any | P4-012 | [Q1](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-016 | Docs: plugin isolation, what it stops and what it does not | docs | ✅ done | any | P4-012 | - |
| P4-017 | Core: tree hash of a plugin folder (pure; symlinks refused) | feat | ✅ done | any | P4-002 | - |
| P4-018 | Core: plugin check report: manifest, pinned versions, install scripts, secrets, permissions | feat | ✅ done | any | P4-017 | - |
| P4-019 | Plugin check: warn on a license outside MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC and 0BSD; fail when it is missing (board 15/12/2026, Q2) | feat | 🟢 ready | any | P4-018 | [Q2](../docs/design/BOARD_QUESTIONS_P45.md) |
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
| P4-031 | Default ceilings: S2 data may go to the local model gateway and the user's own Claude Code session, held for every other destination (board 15/12/2026, Q3) | feat | 🟢 ready | any | P4-028 | [Q3](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-032 | MCP tools and the chat channel through the gate | feat | ✅ done | any | P4-030 | - |
| P4-033 | Core: autonomy rules and their pure resolution (most specific wins, strictest on a tie, fixed floors) | feat | ✅ done | any | P4-005 | - |
| P4-034 | Core: autonomy rules in the control state; a change from any source but the human is refused and audited (milestone M4-E) | feat | ✅ done | any | P4-033 | - |
| P4-035 | Policy engine reads the autonomy rule of each request | feat | 🟢 ready | any | P4-034, P2-032 | - |
| P4-036 | Default autonomy table (normal mode): read allowed, project edits allowed in trusted projects, everything else asks (board 15/12/2026, Q4) | feat | 🟢 ready | any | P4-034 | [Q4](../docs/design/BOARD_QUESTIONS_P45.md) |
| P4-037 | Server: autonomy rules read route and confirmed write route | feat | ✅ done | any | P4-034 | - |
| P4-038 | Docs: autonomy per agent, project and kind of action | docs | ✅ done | any | P4-034 | - |
| P4-039 | Core: budget rules and the pure over-budget check (warn, stop) | feat | ✅ done | any | P4-006 | - |
| P4-040 | Core: counters per session from the journal (tool calls, minutes) | feat | ✅ done | any | P4-039 | - |
| P4-041 | Policy engine denies the next request of a session over a stop budget, audited (milestone M4-F) | feat | 🟢 ready | any | P4-040, P2-032 | - |
| P4-042 | Default budgets: none; a warn-only line at 80 % of the 5-hour limit when the status line reports it (board 15/12/2026, Q5) | feat | 🟢 ready | any | P4-039 | [Q5](../docs/design/BOARD_QUESTIONS_P45.md) |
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

## Phase 5: Wider command

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P5-001 | A second orchestrator adapter | design | ✅ done | any | - | [design](../docs/design/P5-001-second-orchestrator.md) |
| P5-002 | A generic ACP adapter for more interactive agent CLIs | design | ✅ done | any | - | [design](../docs/design/P5-002-acp-adapter.md) |
| P5-003 | stdio, HTTP and REST bridges; connection screen and `/connect` gateway with heartbeats | design | ✅ done | any | - | [design](../docs/design/P5-003-bridges-connect.md) |
| P5-004 | Cost per agent | design | ✅ done | any | - | [design](../docs/design/P5-004-cost-per-agent.md) |
| P5-005 | Install in two commands on clean Windows, macOS and Linux in CI | design | ✅ done | any | - | [design](../docs/design/P5-005-install.md) |
| P5-006 | Adapter template with sample events and tests | design | ✅ done | any | - | [design](../docs/design/P5-006-adapter-template.md) |
| P5-007 | The ZenArch acceptance suite (multi-step task, resume after a cut, refusals, injection) | design | ✅ done | any | - | [design](../docs/design/P5-007-acceptance-suite.md) |
| P5-010 | Core: the bridge event format v1 and its parser, with redaction (pure) | feat | ✅ done | any | P5-003 | - |
| P5-011 | Core: connections in the control state (pair, list, revoke), audited | feat | ✅ done | any | P5-010 | - |
| P5-012 | Server: `/connect/pair`: a six-digit code and the tool's name on screen, the token only after the human confirms (board 15/12/2026, Q7) | feat | 🟢 ready | any | P5-011 | [Q7](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-013 | Server: `/connect/events` and `/connect/heartbeat` with a connection token; rate limit; quiet after three missed beats | feat | ✅ done | any | P5-011 | - |
| P5-014 | CLI: `zenarch bridge -- <command>` forwards only event-format lines | feat | ✅ done | any | P5-010 | - |
| P5-015 | Plugin: REST bridge, loopback GET poll (remote hosts: board question Q8) | feat | ✅ done | any | P5-010 | - |
| P5-016 | UI: connection screen (name, kind, state, last event, last beat, revoke) | feat | ✅ done | any | P5-013 | - |
| P5-017 | Sensor: the status line saves its cost object next to `rate_limits` (fields read from the official docs) | feat | ✅ done | any | P5-004 | - |
| P5-018 | Core: `costCells` fold: value, unit, source, kind, or "not recorded" with a reason (pure) | feat | ✅ done | any | P5-017 | - |
| P5-019 | UI and report: a cost column per agent, labelled API-equivalent where it is | feat | ✅ done | any | P5-018 | - |
| P5-020 | Price table estimates: the board said no; only costs a tool reports (board 15/12/2026, Q9) | feat | ✅ done | board | P5-018 | [Q9](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-021 | OpenClaw adapter: normalizer and redacted fixture (pure) | feat | ⛔ blocked | any | P5-001 | Needs a recorded, redacted fixture from a real OpenClaw gateway (P5-001); none could run in the phase 4/5 cloud run |
| P5-022 | OpenClaw adapter: loopback WebSocket client with a read-only method list | feat | ⛔ blocked | any | P5-021 | Waits for P5-021 |
| P5-023 | OpenClaw adapter: plugin, journal on change, outage and recovery (milestone M5-A) | feat | ⛔ blocked | any | P5-022 | Waits for P5-022 |
| P5-024 | OpenClaw adapter: shared-secret auth, owner-only key file, loopback only, never logged or sent to the browser (board 15/12/2026, Q10) | feat | 🟢 ready | any | P5-022 | [Q10](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-025 | Docs: OpenClaw adapter setup and limits | docs | ⛔ blocked | any | P5-023 | Waits for P5-023 |
| P5-026 | ACP: stdio JSON-RPC client with line limits and refused methods | feat | ✅ done | any | P5-002 | - |
| P5-027 | ACP: pure fold of `session/update` to session states | feat | ✅ done | any | P5-002 | - |
| P5-028 | ACP: permission requests become decision cards; no answer means reject | feat | ✅ done | any | P5-026 | - |
| P5-029 | ACP: launch an agent command from a list the human edits, audited; permission requests become cards, no answer means reject; never Claude (board 15/12/2026, Q11) | feat | 🟢 ready | any | P5-027, P5-028 | [Q11](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-030 | Test: two fake ACP agents show in the register (milestone M5-B) | test | 🟢 ready | any | P5-029 | - |
| P5-031 | CI: install job with Node.js hidden on Ubuntu and macOS (prints the command, stops) | test | ✅ done | any | P5-005 | - |
| P5-032 | CI: install job with Node.js hidden on Windows (winget path) | test | ✅ done | any | P5-005 | - |
| P5-033 | CI: Linux container with no Node.js, two commands to a running `zenarch doctor` (milestone M5-E) | test | ✅ done | any | P5-031 | - |
| P5-034 | Core: install recipe format and its check (forbidden patterns refused) | feat | ✅ done | any | P5-005 | - |
| P5-035 | Core: recipe runner with audit and reverse rollback; the human confirms each step that changes the PC (board 15/12/2026, Q12) | feat | 🟢 ready | any | P5-034 | [Q12](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-036 | Recipe: Claude Code hooks for ZenArch (what `zenarch setup` does) | feat | 🟢 ready | any | P5-035 | - |
| P5-037 | UI: install wizard (questions, steps, "ready" only when tests pass) | feat | 🟢 ready | any | P5-036 | - |
| P5-038 | Template: `templates/adapter/` with client, normalizer, plugin, fixture and tests | feat | ✅ done | any | P5-006 | - |
| P5-039 | CI: type-check and test the template | test | ✅ done | any | P5-038 | - |
| P5-040 | Docs: `docs/adapters.md` (families, allowed signals, fixtures) | docs | ✅ done | any | P5-038 | - |
| P5-041 | Volunteer trial: add a tool from the template in under an hour (milestone M5-F) | research | ⛔ blocked | any | P5-040 | Needs a human volunteer, not an agent |
| P5-042 | Acceptance: multi-step task with a fake agent | test | ✅ done | any | P5-007 | - |
| P5-043 | Acceptance: resume after the server is killed mid-task | test | ✅ done | any | P5-007 | - |
| P5-044 | Core: file claims, a second claim on the same file refused, through the policy engine | feat | ⛔ blocked | any | P5-007, P2-032 | Waits for the policy engine (P2-032) |
| P5-045 | Acceptance: an unauthorised command is refused and audited | test | ⛔ blocked | any | P5-007, P2-032 | Waits for the policy engine (P2-032) |
| P5-046 | Sensor: injection pattern scanner (no model) and the mark on forwarded text | feat | ✅ done | any | P5-007 | - |
| P5-047 | Acceptance: injection detected, plus two agents on one file refused (milestone M5-G) | test | ⛔ blocked | any | P5-044, P5-046 | Waits for P5-044 (file claims, which wait for P2-032) |
