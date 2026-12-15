# P3-006: the human as an executor inside a task

Task [P3-006](../../tasks/phase-3.md), milestone M3-F. Status: design, written 15/12/2026 by the phase 3 cloud run.

## Problem
Some steps of a task can only be done by the human: sign in somewhere, plug in a device, approve a payment, make a call. The lead must be able to hand such a step to the human, and the task must wait for it and go on after it. Milestone M3-F: a task waits for your step and goes on after it.

## Options
| Option | Verdict |
|---|---|
| A. The lead writes the request in its chat and waits | The human may never see it; nothing tracks it. |
| B. A human step is a record of the task; it shows as a card in Needs you; the answer resumes the task | **Recommended** |
| C. A separate to-do list for the human | Splits one task in two places. |

## Recommendation
1. **Step record** in the task log (P3-013): `{ step, task, text (at most 2000 characters), asked (source), state: "open" | "done" | "declined", note?, answered }`. A task with an open human step is in `waiting`.
2. **Who opens one**: the human (from the task card), or the lead through `zenarch_ask_human` with `kind: "do"` (P3-003, P3-035). A question that only needs an answer uses the same tool with `kind: "answer"`.
3. **Card**: Needs you shows "Your step" with the text, the task, who asked, and two buttons: **Done** (with an optional note) and **Can't do** (with a reason). The card uses the existing Needs you list (`needs-you.ts`), so the count in the header and the badge include it.
4. **Resume**: the answer is a human-source write (route with the checks of `src/server/write.ts`), audited. The task goes back to `doing`; if a lead holds it, the note goes to the lead on the channel.
5. A human step is never sent to a model as a permission: it is the human's own work, recorded.

## Entity changes
- Records `step.open`, `step.done`, `step.declined` in `tasks.jsonl`.
- Audit actions with the same names.

## Security under the policy engine and rule 14
- Only the human closes a step; a close from any other source is refused and audited.
- Step text from a lead is untrusted: shown escaped, never run.

## Tests
- Fold: an open step puts the task in `waiting`; done or declined puts it back in `doing`.
- Needs you: an open step is listed once and leaves the list when answered.
- **Milestone M3-F:** a task waits for the human step and goes on after it; an agent-source close is refused.

## Split
Rows P3-051 to P3-056 in [tasks/phase-3.md](../../tasks/phase-3.md).
