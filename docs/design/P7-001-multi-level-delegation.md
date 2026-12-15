# P7-001: multi-level delegation

Task [P7-001](../../tasks/phase-7.md), milestone M7-A. Status: design, written 15/12/2026 by the phase 7 cloud run.

## Problem
Phase 3 allows one level: a lead that holds a task cannot delegate it again through ZenArch (`OneLevelError` in `src/core/delegations.ts`). The phase 7 exit condition asks for a task that goes down three levels and comes back with a correct report. ZenArch still never leads and never judges with a model: each level is an interactive agent session marked "may lead" (P3-025), and ZenArch only records, checks limits and passes text.

## Options
| Option | Verdict |
|---|---|
| A. A lead's sub-delegation is a child task with its own delegation, linked to the parent task; depth fixed at 3 in the core | **Recommended** |
| B. One task, several leads at once | Refused: one receipt and one report per level would be mixed. |
| C. Show the lead tool's own subagents as levels | Refused: what a lead does inside its tool is that tool's business (P3-003); ZenArch would read it from the screen (rule 13). |

## Recommendation
1. **Child tasks.** A lead that wants help asks ZenArch for a child task: `{ parent (task id), title, goal, lead (register id) }`. ZenArch creates a normal task record (source: the agent) and a delegation whose `delegation.start` record carries `parent`. The task log does not change; the link lives in the delegation log only.
2. **Depth** is computed, never stored: a delegation with no parent is level 1; a child is its parent's level plus one. `MAX_DEPTH = 3` is a constant of the core (board Q7, answer A). A request that would make level 4 is refused and audited (`delegation.refused`, reason `depth`), and writes nothing else.
3. **Who may delegate further.** Only the session that holds the running delegation of the parent task, through the MCP tool `zenarch_delegate` in channel mode (the channel knows its own session). The new lead must be marked "may lead", must not be the asking session, and must not hold any task above it in the same tree (no cycle). When the asking lead leads a team (P7-002), the new lead must be a member of that team.
4. **Asking the human** (board Q7, A): the first delegation below level 1 in a tree is an action of kind `delegate` at L2: it asks the human once for that root task. Later ones in the same tree go through the autonomy rules like any other action. Every request passes the bus, the policy engine and the audit log (rule 14); P7-004 waits for the policy engine (P2-032).
5. **Briefs go down.** A child brief is `briefFor` of the child task plus a section "Parent task" (the parent task id and title) and the level: "You are at level N of 3". At level 3 the limit line says "do not delegate again"; below it says "you may ask ZenArch for a child task with `zenarch_delegate`". The goal is the parent lead's text, quoted line by line as today.
6. **Reports come up.** A child lead reports with `zenarch_report_task` as at level 1 (P3-034). ZenArch writes the child's receipt, then sends the parent lead one channel message: the child task id, its summary, and the receipt id. The parent's own report later rolls up with links to each child's report and receipt (P7-006). A receipt stays per level: a parent never gets a child's proof as its own.
7. **Locks.** Locks stay per session (P3-045). Parent and child in the same folder conflict on the same file, which is what we want: the child's brief names the files the parent holds as "in use by your parent lead" when the lock files say so. No lock is inherited or handed down.
8. **Lead cap.** The cap (P3-064) counts the running delegations of every level (P7-007). A child over the cap stays queued (`ready`) and starts when a lead ends. When every running lead is an ancestor of the new child, the child could never start while they wait for it: the request is refused at once with "the lead cap leaves no room below you" and audited, instead of a silent deadlock.
9. **Ending.** When the human cancels a task, ZenArch ends the running delegations of its children too (reason `parent-ended`) and moves the open child tasks to `cancelled`, each record with the human source. A child that ends does not end its parent.

## Entity changes
- `delegation.start` data gains `parent?: <task id>`. Old records without it are level 1, so the log needs no migration.
- `delegation.end` reasons gain `parent-ended`.
- Action kind `delegate` in `ACTION_KINDS` (P7-004).
- Audit actions `delegation.refused` (reason `depth`, `cycle`, `not-a-lead`, `not-in-team`, `cap`).

## Files and contracts
| File | Change |
|---|---|
| `src/core/delegations.ts` | `parent` on start; `depthOf(delegations, task)` and `checkChild(delegations, input)` pure; `MAX_DEPTH`; `OneLevelError` kept for a lead source with no `parent` |
| `src/core/delegation-tree.ts` (new) | pure tree of a root task: levels, leads, status of each node; used by the roll-up and the UI |
| `src/core/brief.ts` | `briefFor(task, level?)`: parent section and the level line |
| `src/server/mcp` channel tools | `zenarch_delegate`, only in channel mode, only from the holder of the parent |

## Limits
- Depth 3; at most 20 children per task and 100 tasks per tree (refused past them, audited).
- Child title and goal have the limits of a task (`MAX_TITLE`, `MAX_GOAL`).

## Tests
- Depth: levels 1, 2 and 3 are accepted; level 4 is refused, audited, and writes no task and no delegation.
- A request from a session that does not hold the parent is refused; a cycle (a lead above in the tree) is refused.
- Cap: with a cap of 2 and a level-1 lead running, a level-2 child starts; with a cap of 1 it is refused with the cap reason.
- Brief: level 3 says "do not delegate again"; the goal is quoted.
- Cancel: cancelling the root ends every child delegation with `parent-ended`.
- **Milestone M7-A** (P7-009): a fake task goes down three levels and comes back with a report that links each level's receipt.

## Board questions
- **Q7**: answered A by the standing answer of 15/12/2026.

## Split
P7-003 (records, depth, refusals), P7-011 (brief of a lower level), P7-004 (the request through the policy engine and the MCP tool), P7-006 (roll-up), P7-007 (cap at every level), P7-008 (UI tree), P7-009 (test), P7-010 (docs). Each fits under 200 changed lines.
