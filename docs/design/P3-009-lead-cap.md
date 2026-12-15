# P3-009: default cap on concurrent delegated leads

Task [P3-009](../../tasks/phase-3.md), milestone M3-I. Status: design, written 15/12/2026 by the phase 3 cloud run. The measurement itself needs a real laptop (lane `day`).

## Problem
Each delegated lead is an interactive agent session with its own process and memory. ZenArch must run on a dual-core, 8 GB laptop (rule 3). The exit condition: a default cap on concurrent delegated leads that fits such a laptop, found by measurement, adjustable in Settings, with the extra work queued.

## Options
| Option | Verdict |
|---|---|
| A. A fixed number typed in the code | Refused by rule 11 unless a script can regenerate it. |
| B. A measured default, kept in the control state, changed only by the human, with a queue for the rest | **Recommended** |
| C. An automatic cap from the free memory at each hand-off | Changes behaviour under the user's feet; can come later as a warning. |

## Recommendation
1. **Measure** with a script, `scripts/measure-leads.mjs`, that reads the resident memory and CPU time of the ZenArch process and of each running interactive session process, once a second, while 1, 2 and 3 leads work on the same sample task, and prints a table. It spends no tokens of its own; the sessions it watches are the board's own. It runs on the board's dual-core 8 GB laptop ([TO VERIFY] that such a machine is available).
2. **Default** = the largest number of leads whose peak memory leaves at least 2 GB free on that laptop, from the script's output (board question Q9 picks it from the table). Until then the cap is 1, the safest value.
3. **Setting**: control document `limits.json` `{ v: 1, leads }`, changed only from the human source in Settings, audited.
4. **Queue**: a hand-off over the cap is not refused: the task stays `ready` in the agent's queue (P3-026), and the dispatcher hands it out when a lead ends.

## Entity changes
- Control document `limits.json`.
- Audit action `limits.change`.

## Security under the policy engine and rule 14
- The cap is a limit, never a permission: raising it never lets an action pass that the policy engine would refuse.
- Only a human-source write changes it.

## Tests
- Dispatcher (fake clock): with a cap of 1, the second hand-off waits and starts when the first lead ends.
- Setting: an agent-source change is refused and audited.

## Board questions
- **Q9**: the default cap, from the measured table.

## Split
Rows P3-064 to P3-068 in [tasks/phase-3.md](../../tasks/phase-3.md).
