# P4-006: budgets and the post-write secret check

Task [P4-006](../../tasks/phase-4.md), milestone M4-F. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
Milestone M4-F: over-budget work is stopped, and a secret written to a file is caught. ZenArch reads agents through hooks and never runs them itself (rule 4), so "stop" can only mean: the next permission request of that session is denied with a reason, through the decision hook and the policy engine. ZenArch never kills an agent process.

## Budgets
### What can be counted honestly
| Counter | Source | State |
|---|---|---|
| Tool calls per session | `PreToolUse` / `PostToolUse` lines in the journal | available |
| Minutes since the session started | `SessionStart` line in the journal | available |
| Share of the 5-hour and 7-day limits | `rate_limits` saved by `statusline.mjs` (subscriptions only) | available, account-wide, not per session |
| Money | Not recorded: the status line sensor saves no cost on purpose | "not recorded" (P5-004 decides) |

### Recommendation
1. A budget rule: `{ agent?, project?, metric: "tool-calls" | "minutes" | "limit-5h-percent", limit, action: "warn" | "stop" }`, kept in the control state like autonomy rules.
2. A pure check `overBudget(rules, counters) -> { warn[], stop[] }`, with the rule that fired.
3. `warn` adds a "needs you" line. `stop` makes the policy engine answer `deny` to the session's next permission request, with the reason "budget reached: <rule>", and audits it. Wiring waits for the policy engine (P2-032).
4. No budget is set by default until the board answers Q5.

## Post-write secret check
1. On `PostToolUse` for the file-writing tools (Write, Edit, MultiEdit, NotebookEdit [TO VERIFY] the exact tool names in the Claude Code hooks reference), the sensor reads the written file (capped at 1 MB, text only) and runs the existing scanner `src/sensors/secrets.mjs`.
2. A hit appends one journal line `secret.written` with the file path, the rule name and the line number, **never the matched text**.
3. The core turns it into a "needs you" line and one audit entry. ZenArch does not edit or delete the file; the human decides.
4. Speed: the check runs only for writing tools and stops at the first hit; `node scripts/bench-hook.mjs` must stay within its current budget.

## Entity changes
Journal type `secret.written`; audit actions `budget.stop`, `secret.written`; budget rules in the control state.

## Security under the policy engine and rule 14
Budgets only make the engine stricter; nothing here can allow what the engine denies. The secret check reads a file the agent just wrote, inside the session's folder, and sends nothing anywhere.

## Tests
- Budget check: under, at and over the limit; most specific rule wins; warn and stop apart.
- Counters from a fixture journal.
- Sensor: a file with a fake key gives one `secret.written` line without the key text; a clean file gives none; a binary or huge file is skipped.
- Milestone: an over-budget session's next request is denied (after P2-032); a written secret shows in "needs you".

## Split
Rows P4-039 to P4-045 in [tasks/phase-4.md](../../tasks/phase-4.md).
