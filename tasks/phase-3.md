# Phase 3: Orders and tasks

The tasks of phase 3, one pull request each. What the phase delivers and its milestones: [docs/roadmap/phase-3.md](../docs/roadmap/phase-3.md). Rules and columns: [README.md](README.md).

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
| P3-017 | Scheduler: one catch-up run at start for a recurring task that missed runs while ZenArch was off, however many it missed (board 15/12/2026, Q2) | feat | ✅ done | any | P3-015 | [Q2](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-018 | Server: `/api/tasks` read route and write routes (create, edit, move, archive), same-origin JSON, every write audited | feat | ✅ done | any | P3-013 | - |
| P3-019 | UI: Tasks tab with the Kanban: six columns, cancelled hidden (board 15/12/2026, Q3) | feat | 🟢 ready | any | P3-018 | [Q3](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-020 | UI: calendar of recurring tasks: a Calendar switch at the top of the Tasks tab shows the month in place of the board (board 15/12/2026, Q3) | feat | 🟢 ready | any | P3-018, P3-014 | [Q3](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-021 | Live check: a recurring task runs 7 days on the board PC (milestone M3-A) | test | 🟢 ready | day | P3-016, P3-019 | - |
| P3-022 | Docs: `docs/tasks.md` (statuses, recurring rules, what the scheduler does and does not) | docs | ✅ done | any | P3-018 | - |
| P3-023 | Core: agent register, a pure merge of sessions and agent-company agents into one row list (id, kind, tool, project, name, last signal) | feat | ✅ done | any | P3-002 | - |
| P3-024 | Core: heartbeat state live, quiet or gone from the last signal (pure); test: an agent appears, goes quiet and comes back (milestone M3-B) | feat | ✅ done | any | P3-023 | - |
| P3-025 | Core: "may lead" marks in the control document `leads.json`, human source only, audited; no agent may lead before a mark (board 15/12/2026, Q4) | feat | 🟢 ready | any | P3-010, P3-023 | [Q4](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-026 | Core: queue per agent derived from the task fold (its ready tasks, oldest first) | feat | ✅ done | any | P3-013, P3-023 | - |
| P3-027 | Server and MCP: register read route and read tool `zenarch_agents` with heartbeat and queue length | feat | ✅ done | any | P3-024, P3-026 | - |
| P3-028 | UI: heartbeat dot and queue count on the Agents tab rows | feat | ✅ done | any | P3-027 | - |
| P3-029 | Docs: the agent register, heartbeat states and queues | docs | ✅ done | any | P3-027 | - |
| P3-030 | Core: the brief of a task (pure Markdown: goal quoted, folder, limits, evidence asked, report format, the rewrite-and-skills instruction of 14/12) | feat | ✅ done | any | P3-013 | - |
| P3-031 | Core: delegation records in `control/delegations.jsonl`; a delegation request from a lead source is refused and audited (one level) | feat | ✅ done | any | P3-010, P3-013 | - |
| P3-032 | Server: hand a task to a live lead session as a channel message, through the policy engine | feat | 🟢 ready | any | P3-030, P3-031, P2-032 | - |
| P3-033 | Server: hand a task to a new session in a visible terminal (launch flow, brief as the first message), through the policy engine | feat | 🟢 ready | any | P3-030, P3-031, P2-032 | - |
| P3-034 | MCP: `zenarch_report_task` in channel mode, accepted only from the assigned session; report saved in `reports/`, task to review | feat | 🟢 ready | any | P3-031, P2-032 | - |
| P3-035 | MCP: `zenarch_ask_human`: the task waits, the question shows in Needs you, the answer goes back on the channel | feat | 🟢 ready | any | P3-034 | - |
| P3-036 | Default hand-off: a new session in a visible terminal; a live marked session only when the human picks it (board 15/12/2026, Q5) | feat | 🟢 ready | any | P3-032, P3-033 | [Q5](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-037 | Live check: 5 real tasks from goal to report without another tool (milestone M3-C) | test | 🟢 ready | day | P3-034, P3-019 | - |
| P3-038 | Docs: `docs/delegation.md` (brief, hand-off, one level, report) | docs | 🟢 ready | any | P3-034 | - |
| P3-039 | Core: action envelope and the closed list of phase 3 action kinds, each with its pure parameter check | feat | 🟢 ready | any | P3-004 | - |
| P3-040 | Core: `requestAction`: parameters, then the bus, the policy engine and the audit log, then the core handler; refused actions write only their audit line | feat | 🟢 ready | any | P3-039, P2-032 | - |
| P3-041 | CLI: `zenarch task add`, `move`, `list` as callers of `requestAction`, with the source `agent` (board 15/12/2026, Q6) | feat | 🟢 ready | any | P3-040 | [Q6](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-042 | MCP: write tools listed only in channel mode, each one a `requestAction` with the agent source | feat | 🟢 ready | any | P3-040 | - |
| P3-043 | Test: an action the policy denies is refused and writes only its audit line (milestone M3-D) | test | 🟢 ready | any | P3-040 | - |
| P3-044 | Docs: `docs/actions.md` (kinds, sources, the one path down) | docs | 🟢 ready | any | P3-040 | - |
| P3-045 | Core: lock files `control/locks/<sha256>.json` taken with an exclusive create, a 10-minute lease, renewal and take-over of an expired lock (pure parts tested) | feat | ✅ done | any | P3-005, P3-010 | - |
| P3-046 | Sensor: `lock.mjs` PreToolUse hook on the file-edit tools: take or renew, or deny when another session holds the file; fails open; within the hook speed budget | feat | ✅ done | any | P3-045 | - |
| P3-047 | Test: a second session on a locked file is refused, then gets it after release or lease end (milestone M3-E) | test | ✅ done | any | P3-046 | - |
| P3-048 | Setup: `zenarch setup` installs the lock hook, on by default (board 15/12/2026, Q7) | feat | ✅ done | any | P3-046 | [Q7](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-049 | Server and UI: locks listed per session, and a human release, audited | feat | 🟢 ready | any | P3-045 | - |
| P3-050 | Docs: `docs/locks.md` (what is locked, lease, fail open) | docs | ✅ done | any | P3-047 | - |
| P3-051 | Core: human steps in the task log (open, done, declined with a note); an open step puts the task in waiting | feat | ✅ done | any | P3-006, P3-013 | - |
| P3-052 | Server: the human step answer route (done with a note, or can't do with a reason), human source only, audited | feat | ✅ done | any | P3-051 | - |
| P3-053 | Needs you lists open human steps; UI card "Your step" with Done and Can't do | feat | 🟢 ready | any | P3-052 | - |
| P3-054 | Delegation: after a human step the lead gets the note on the channel and the task goes on | feat | 🟢 ready | any | P3-052, P3-034 | - |
| P3-055 | Test: a task waits for the human step and goes on after it; an agent-source close is refused (milestone M3-F) | test | ✅ done | any | P3-052 | - |
| P3-056 | Docs: the human as an executor | docs | 🟢 ready | any | P3-053 | - |
| P3-057 | Core: receipts in `control/receipts.jsonl` and their pure fold; the claim and the proof kept in separate fields | feat | ✅ done | any | P3-008, P3-010 | - |
| P3-058 | Core: proof from signals: the file edits and commands of the assigned session between hand-off and report, read from the journal | feat | ✅ done | any | P3-057, P3-031 | - |
| P3-059 | Core: the done gate: a move to done without a proof item is refused and audited (milestone M3-H) | feat | ✅ done | any | P3-057, P3-013 | - |
| P3-060 | Core: the undo line of each effect (file edits: the git command to show; other effects: none), shown, never run | feat | ✅ done | any | P3-057 | - |
| P3-061 | The human may close a task without evidence; the card keeps the label "closed by you, no evidence" (board 15/12/2026, Q8) | feat | ✅ done | any | P3-059 | [Q8](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-062 | UI: receipt panel: the claim, then the proof, then the effect and the undo | feat | 🟢 ready | any | P3-059, P3-060 | - |
| P3-063 | Docs: `docs/receipts.md` (claim and proof, the done gate, honest undo) | docs | ✅ done | any | P3-059 | - |
| P3-064 | Core: the lead cap in the control document `limits.json` (1 until board question Q9), human source only; the dispatcher keeps the rest queued | feat | 🟢 ready | any | P3-009, P3-010, P3-026 | - |
| P3-065 | Script: `scripts/measure-leads.mjs` prints memory and CPU of ZenArch and each interactive session, once a second | chore | 🟢 ready | any | P3-009 | - |
| P3-066 | Measure 1, 2 and 3 leads on a dual-core 8 GB laptop with the script | research | 🟢 ready | day | P3-065 | - |
| P3-067 | Default lead cap: the largest number in the measured table whose peak memory leaves at least 2 GB free (board 15/12/2026, Q9) | feat | 🟢 ready | any | P3-066, P3-064 | [Q9](../docs/design/BOARD_QUESTIONS_P3.md) |
| P3-068 | UI: Settings row for the lead cap | feat | 🟢 ready | any | P3-064 | - |
