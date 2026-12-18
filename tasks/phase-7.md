# Phase 7: Chain of command and orchestra (after 1.0)

Multi-level delegation with teams, an independent review gate, a Models tab with an orchestra lead and model-free evals, and linked operations with checkpoints and compensation. Scope and exit condition: [ROADMAP.md](../ROADMAP.md), phase 7. Milestones: [docs/roadmap/phase-7.md](../docs/roadmap/phase-7.md). Rules and columns: [README.md](README.md). Board questions: [BOARD_QUESTIONS_P6_P10.md](../docs/design/BOARD_QUESTIONS_P6_P10.md).

Exit condition: a task goes down three levels and comes back with a correct report.

Rows are coarse: they are split again when phase 6 ends. A build row stays `design` until its design row is done. Rules that bind this phase: ZenArch never judges with a model, and it leads only through a plan written by the connected model and seen by the person (board 18/12/2026, P7-090) (intent list: no built-in models); every delegation, routed request and compensation is an action through the policy engine (rule 14); model gateways stay on loopback unless the board amends rule 4; undo is honest: ZenArch shows the native undo of each tool and runs nothing the human did not approve.

## A. Multi-level delegation (M7-A)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P7-001 | Multi-level delegation: depth limit, who may delegate further, how briefs go down and reports come up, locks and the lead cap at each level | design | ✅ done | any | - | [design](../docs/design/P7-001-multi-level-delegation.md) |
| P7-002 | Teams with a lead: the team record, members from the agent register, one lead per team | design | ✅ done | any | - | [design](../docs/design/P7-002-teams.md) |
| P7-003 | Core: delegation records with a parent and a depth; a delegation past the depth limit refused and audited (pure) | feat | ✅ done | any | P7-001, P3-031 | - |
| P7-004 | Core: a lead may delegate one level down when the board's rule allows it (Q7), through the policy engine | feat | ✅ done | any | P7-003, P7-005, P7-011, P2-032 | [Q7](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P7-005 | Core: teams in the control state (create, members, lead), human source only, audited | feat | ✅ done | any | P7-002, P3-023, P3-025 | - |
| P7-006 | Core: reports roll up: each level's report joins its parent's with links, receipts kept per level | feat | ✅ done | any | P7-003, P3-034, P3-057 | - |
| P7-007 | Dispatcher: the lead cap counts the leads of every level; extra work stays queued | feat | ✅ done | any | P7-003, P3-064 | - |
| P7-008 | UI: the delegation tree of a task, level by level, with the state of each level | feat | 🟢 ready | any | P7-006 | - |
| P7-009 | Test: a fake task goes down three levels and comes back with a report that links the receipt of every level (milestone M7-A) | test | ✅ done | any | P7-004, P7-006, P7-007 | - |
| P7-010 | Docs: `docs/delegation.md` for several levels and teams | docs | ✅ done | any | P7-009, P3-038 | - |
| P7-011 | Core: the brief of a lower level: the parent task, "level N of 3", and whether it may delegate again (pure) | feat | ✅ done | any | P7-003 | - |
| P7-012 | Server: `GET /api/teams` and the human write route, audited `team.change` | feat | 🟢 ready | any | P7-005 | - |
| P7-013 | UI: teams in the Agents tab, lead first, members with their heartbeat (read only) | feat | 🟢 ready | any | P7-012 | - |
| P7-014 | Core: ask the human once per tree: the human's approval of the first child of a root task lets the later children of that tree go to the autonomy rules (Q7) | feat | ✅ done | any | P7-004 | [Q7](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P7-015 | MCP: `zenarch_delegate` in channel mode: the holding lead asks for a child task; the request goes to `task.delegate` with the channel's own session as the source | feat | ✅ done | any | P7-004, P3-034 | - |

## B. Review gate (M7-B)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P7-020 | Review gate: what an independent review is (a session that did not do the work, or the human), the checks without a model, when "done" waits | design | ✅ done | any | - | [design](../docs/design/P7-020-review-gate.md) |
| P7-021 | Core: model-free checks of a receipt: a test ran and passed, a diff exists, changed paths stay in the task's folder (pure, table driven) | feat | ✅ done | any | P7-020, P3-058 | - |
| P7-022 | Core: the review step: a reviewer other than the doer is assigned as the board picks (Q8), its verdict kept in the receipt | feat | ✅ done | any | P7-020, P7-027, P3-059 | [Q8](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P7-023 | Core: "send back": a failed review returns the task to its lead with the reasons, audited | feat | ✅ done | any | P7-022 | - |
| P7-024 | UI: the review panel: the checks, the reviewer's verdict, and the claim and the proof apart | feat | 🟢 ready | any | P7-022, P3-062 | - |
| P7-025 | Test: a weak result (no test run, or a file outside the folder) is sent back (milestone M7-B) | test | ✅ done | any | P7-021, P7-023 | - |
| P7-026 | Docs: `docs/review-gate.md` (what is checked, who reviews, what "done" means now) | docs | 🟢 ready | any | P7-025 | - |
| P7-027 | Core: the review settings in the control document `review.json` (on or off, test commands, default reviewers), off by default, human source only, audited | feat | ✅ done | any | P7-020, P3-010 | - |
| P7-028 | MCP: `zenarch_review_task` in channel mode, accepted only from the assigned reviewer; the verdict to the review step | feat | ✅ done | any | P7-022, P3-034 | - |
| P7-029 | Core: when the review gate is on, a non-human "done" of a delegated task needs proof, no failed check and a reviewer "pass" newer than the last report; else refused and audited `task.done.refused` reason `review` | feat | ✅ done | any | P7-022, P7-027 | [Q8](../docs/design/BOARD_QUESTIONS_P6_P10.md) |

## C. Models tab (M7-C)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P7-040 | Models tab and the orchestra lead: what it lists, what may be routed where, by rules the human writes | design | ✅ done | any | - | [design](../docs/design/P7-040-models-tab.md) |
| P7-041 | Model-free evals: a set of tasks with checks by rules (tests, expected files), run on demand, results in the journal | design | ✅ done | any | - | [design](../docs/design/P7-041-evals.md) |
| P7-042 | Core: the model list from signals: each session's model as its tool reports it, each saved gateway's models, or "not recorded" with the reason | feat | ✅ done | any | P7-040, P1-095 | - |
| P7-043 | UI: Models tab, read only | feat | 🟢 ready | any | P7-042, P7-048 | - |
| P7-044 | Core: routing rules (a kind of task to a target), human source only, audited; each routed request passes the policy engine (board Q9) | feat | ✅ done | any | P7-040, P2-032 | [Q9](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P7-045 | Core: the eval runner: a task, its checks, its result; never a model as the judge | feat | ✅ done | any | P7-041, P7-021 | - |
| P7-046 | Test: work routed by a rule and checked by an eval (milestone M7-C) | test | 🟢 ready | any | P7-044, P7-045, P7-049 | - |
| P7-047 | Docs: `docs/models.md` (the tab, routing rules, evals, what never changes in the agent tools' settings) | docs | 🟢 ready | any | P7-046 | - |
| P7-048 | Server: `GET /api/models` and `POST /api/models/refresh` (human, one saved gateway, loopback only, no key in the answer) | feat | 🟢 ready | any | P7-042 | - |
| P7-049 | MCP: `zenarch_route` for the orchestra lead: the kind's rule, the send gate, one completion from a saved loopback gateway, audited without the prompt | feat | 🟢 ready | any | P7-044, P3-040 | - |
| P7-050 | Core: eval sets in the control document `evals.json`, human source only, audited; paths inside the set's folder | feat | ✅ done | any | P7-041, P7-045 | - |

## D. Linked operations (M7-D)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P7-060 | Linked operations: steps with checkpoints, a compensation per step, what can be undone and what can only be shown | design | ✅ done | any | - | [design](../docs/design/P7-060-linked-operations.md) |
| P7-061 | Context bridge: what moves between models and sessions (brief, hand-over brief, receipts), and the send gate on the way | design | ✅ done | any | - | [design](../docs/design/P7-061-context-bridge.md) |
| P7-062 | Core: operation records in the control state: steps, checkpoints, the compensation of each step (pure fold) | feat | ✅ done | any | P7-060, P3-010 | - |
| P7-063 | Core: after a failed step, the compensations in reverse order as actions at their own risk level (board Q10) | feat | ✅ done | any | P7-062, P7-067, P3-040, P3-060 | [Q10](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P7-064 | Core: the context bridge pack from the brief, the receipts and the report, labelled and passed through the send gate | feat | ✅ done | any | P7-061, P2-064, P4-028 | - |
| P7-065 | Test: a failed step is undone with fake steps, each compensation approved first (milestone M7-D) | test | ✅ done | any | P7-063 | - |
| P7-066 | Docs: `docs/linked-operations.md` and the context bridge | docs | 🟢 ready | any | P7-065, P7-064 | - |
| P7-067 | Core: the compensation of one step (git from the checkpoint and the receipt, a given action, or none) and the next one to propose, in reverse order (pure) | feat | ✅ done | any | P7-062, P3-060 | - |
| P7-068 | UI: an operation, step by step: checkpoint, receipt, effect, and the compensation card | feat | 🟢 ready | any | P7-063 | - |
| P7-069 | Core: the context pack in the hand-off and in the hand-over brief | feat | 🟢 ready | any | P7-064, P2-064 | - |
| P7-070 | Core: run the steps of an accepted operation one at a time through `requestAction`, with the checkpoint before each step and its receipt after; a failed step proposes the first compensation | feat | 🟢 ready | any | P7-063 | - |

## F. ZenArch plans and leads (M7-F, the board, 18/12/2026)
The person gives a goal; ZenArch has the connected model write a plan, shows it on a plan board, gives each step to an agent, checks it and reports. Goes out in 0.2.2.

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P7-090 | Design: ZenArch plans and leads, on a plan board | design | ✅ done | any | - | [design](../docs/design/P7-090-zenarch-leads.md) |
| P7-091 | Core: the plan schema, its checks (limits, no loops) and its stages (pure) | feat | 🟢 ready | any | P7-090 | [design](../docs/design/P7-090-zenarch-leads.md) |
| P7-092 | Core: the planning request to the connected model, one retry, ZEN-PLAN-01 | feat | 🟢 ready | any | P7-091 | [design](../docs/design/P7-090-zenarch-leads.md) |
| P7-093 | Core: the runner with after, who, side-by-side steps within the lead cap, the check and one send-back | feat | 🟢 ready | any | P7-091, P7-070 | [design](../docs/design/P7-090-zenarch-leads.md) |
| P7-094 | Server: plan, accept, change and recipes routes | feat | 🟢 ready | any | P7-092, P7-093 | [design](../docs/design/P7-090-zenarch-leads.md) |
| P7-095 | UI: the plan board, the goal box and the recipe chips | feat | 🟢 ready | any | P7-094 | [design](../docs/design/P7-090-zenarch-leads.md) |
| P7-096 | Core: recipes in `control/recipes.json`, three that come with ZenArch | feat | 🟢 ready | any | P7-091 | [design](../docs/design/P7-090-zenarch-leads.md) |
| P7-097 | The handbook page on plans and the ZEN-PLAN codes | docs | 🟢 ready | any | P7-091 | [design](../docs/design/P7-090-zenarch-leads.md) |
| P7-098 | Test: a goal to a report with a fake model and fake agents (milestone M7-F) | test | 🟢 ready | any | P7-095 | [design](../docs/design/P7-090-zenarch-leads.md) |

## E. Phase exit (M7-E)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P7-080 | A real task goes down three levels and comes back with a correct report (exit condition) | test | 🙋 board | board | P7-009, P7-025 | - |
| P7-081 | Release of phase 7: changelog, notes, package (version number: board) | chore | 🙋 board | board | P7-080 | - |
