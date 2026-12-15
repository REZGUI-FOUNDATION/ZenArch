# Phase 3: Orders and tasks

**State:** design notes started by the phase 3 cloud run (15/12/2026); see [docs/design/](../design/). **Release:** 0.3.0. **Tasks:** [tasks/phase-3.md](../../tasks/phase-3.md). Levels and statuses: [README.md](README.md).

## Goal
You give a goal in plain words. ZenArch turns it into a brief, hands it to a delegated lead, and calls you only for exceptions. The result comes back as a short summary and a Markdown report, with evidence.

## In this phase
- A Tasks tab (Kanban, recurring tasks, calendar), an agent register with heartbeat and queue.
- One level of delegation; CLI and MCP actions, always through the policy engine.
- Resource locks, the human as an executor inside a task, receipts with effect and undo.

## Not in this phase
- Multi-level delegation and teams (phase 7). Plugin isolation (phase 4).

## Milestones

| ID | Milestone | What you get | Done when | Status | Tasks |
|---|---|---|---|---|---|
| M3-A | Tasks tab | Kanban and recurring tasks with a calendar | A recurring task runs 7 days unattended | 🔨 doing | P3-001, P3-013 to P3-022 |
| M3-B | Agent register | Every agent with its heartbeat and its queue | Agents appear, go quiet and come back in tests | 🔨 doing | P3-002, P3-023 to P3-029 |
| M3-C | Delegation | A goal goes to a lead and returns a summary and a report | 5 real tasks go from goal to report without opening another tool | 🔨 doing | P3-003, P3-030 to P3-038 |
| M3-D | Actions through policy | CLI and MCP actions, each through the policy engine | An unauthorised action is refused in a test | 🔨 doing | P3-004, P3-039 to P3-044 |
| M3-E | Resource locks | No two agents on one file | A second agent on a locked file waits or is refused (test) | 🔨 doing | P3-005, P3-045 to P3-050 |
| M3-F | Human as executor | A task step can be yours, with its own card | A task waits for your step and goes on after it | 🔨 doing | P3-006, P3-051 to P3-056 |
| M3-G | Control state | What ZenArch decided is kept apart from the rebuildable index | Rebuilding the index loses no decision (test) | ✅ done | P3-007, P3-010 to P3-012 |
| M3-H | Receipts and evidence | Each result shows its effect and its undo; "done" needs evidence | A "done" with no diff, test result or file paths is refused | 🔨 doing | P3-008, P3-057 to P3-063 |
| M3-I | Concurrency cap | A safe default number of parallel leads for a weak laptop | Measured on a dual-core 8 GB laptop [TO VERIFY], adjustable in Settings | 🔨 doing | P3-009, P3-064 to P3-068 |

## Exit conditions
From [ROADMAP.md](../../ROADMAP.md), phase 3: 5 real tasks from goal to report without another tool (M3-C); a recurring task runs 7 days unattended (M3-A); "done" refused without concrete evidence, the claim shown apart from the proof (M3-H); a measured default cap on concurrent leads, with the extra work queued (M3-I).

## Before it starts
Each milestone is split into one-PR tasks in a new `tasks/phase-3.md`, the same way as phase 2.
