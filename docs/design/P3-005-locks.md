# P3-005: resource locks, no two agents on one file

Task [P3-005](../../tasks/phase-3.md), milestone M3-E. Status: design, written 15/12/2026 by the phase 3 cloud run.

## Problem
With several leads at work (P3-003, P3-009), two sessions can edit the same file and overwrite each other. ENTITY-MODEL, section 6: a resource can be locked for one holder for a limited time, then handed over safely. The milestone: a second agent on a locked file waits or is refused (test).

## Options
| Option | Verdict |
|---|---|
| A. Ask each lead in its brief to stay out of other files | Not enforced; a hope, not a lock. |
| B. Lock files in the control state, taken and checked by a hook before each file edit | **Recommended** |
| C. Git worktrees per lead | A good native tool, but it changes the user's repository layout; a later option for leads that work in their own branch. |

## Recommendation
1. **Lock = one file** `<home>/control/locks/<sha256 of the resolved path>.json` holding `{ path, holder (session id), taken, until }`. It is taken with an exclusive create (`wx` flag), so two hooks racing for it cannot both win. No server is needed for the check.
2. **Lease**: 10 minutes, renewed by each edit of the holder. An expired lock is taken over by renaming it away first, so only one taker wins.
3. **Hook**: a new zero-dependency sensor `src/sensors/lock.mjs`, a `PreToolUse` hook with the matcher `Edit|Write|NotebookEdit`. It reads `tool_input.file_path` (absolute for Edit and Write; `notebook_path` for NotebookEdit, as `sitrep.ts` already reads it), takes or renews the lock, or prints `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"..."}}`, whose reason is shown to Claude: "locked by another session until HH:MM; try again later". Source: https://code.claude.com/docs/en/hooks, read 15/12/2026 (MultiEdit is not on that page). The agent sees the refusal and can wait and retry: that is the "waits or is refused" of the milestone.
4. **Fails open**: any error in the hook (unreadable folder, bad input) means no output and exit 0, like `decide.mjs`. A lock is coordination between the user's own agents, not a security wall; blocking every edit on a bug is worse.
5. **Release**: when the holder's session ends (hook `SessionEnd`; its hooks share a 1.5-second budget, so the release only removes files), at the lease end, or by the human from the UI (a human-source write route, audited).
6. **Scope**: files inside a project folder. Folders, servers and devices can use the same files later.
7. Installing the hook is part of `zenarch setup`, like the other hooks; whether it is on by default is board question Q7.

## Entity changes
- Folder `<home>/control/locks/`.
- Audit actions `lock.take`, `lock.renew`, `lock.refused`, `lock.release` (written by the server from the folder's changes and by the release route; the hook itself only writes the lock files and the journal line).

## Security under the policy engine and rule 14
- The hook is a sensor that writes only lock files in its own folder; it never calls another plugin.
- A path outside the session's project folder is not locked and not refused (the native permission flow handles it).
- The human release goes through `src/server/write.ts` checks.

## Tests
- Two takers racing for one lock: exactly one wins.
- **Milestone M3-E:** session B's edit of a file session A holds is refused; after A's release or the lease end, B takes it.
- Expired lock taken over once; a broken lock file is replaced; the hook fails open on bad input.
- Speed: the hook stays within the budget of `node scripts/bench-hook.mjs`.

## Board questions
- **Q7**: is the lock hook installed and on by default.

## Split
Rows P3-045 to P3-050 in [tasks/phase-3.md](../../tasks/phase-3.md).
