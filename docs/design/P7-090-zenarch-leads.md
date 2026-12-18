# P7-090: ZenArch plans and leads, on a plan board

Board decision, 18/12/2026. It amends principle 14 ("ZenArch never leads itself; it appoints a lead session") and the phase 7 rule "ZenArch itself never leads". The board wants ZenArch to hold more control: take a goal, split it, give each part to the right agent, watch it, check it and report. This page says how, without breaking the rules that stay.

## What stays true
- **ZenArch bundles no model.** The plan is written by the person's own connected model (the local gateway of P6-125, or a Claude Code lead session). ZenArch sends the request, checks the answer against a schema and draws it. The core holds no NLP.
- **Every step is an action.** Each step goes through the event bus, the policy engine and the audit log (rule 14), like every delegation today (P3-040, P7-003).
- **The person sees the plan before work starts.** In normal mode the person accepts the plan. In godmode it starts at once and the person can stop it at any time (the godmode answers of 15/12/2026: godmode asks only for money and permission changes).
- **Proof, not claims.** A step is done when its check passes: receipts and proof (P3-008), the review gate (P7-020) and the model-free evals (P7-041). A lead saying "done" is not enough.

## The flow
1. **A goal.** The person types a goal in the chat or in the goal box on the Command page: "build me a small app to track my tasks", "find why the tests fail". Button: **Plan it** (خطّط لها).
2. **The plan.** ZenArch asks the connected model for a plan. The request carries the goal, the handbook passage on plans, and what ZenArch knows: the agent register (P3-002), the teams (P7-002), the tools found on this PC (P6-144), the lead cap (P3-009) and the budgets. The answer must match the plan schema below. A bad answer is asked again once, then the code `ZEN-PLAN-01` speaks. The moving mark shows while it waits.
3. **The plan board.** The plan is drawn as cards with arrows (see below). The person can change it: drag a card to another agent, add a step with **+**, remove one, or ask in the chat ("add a testing step"); the model's change is shown as a difference before it applies.
4. **Accept.** The plan becomes a linked operation (P7-060): `op.create` from the lead source, then `op.accept` by the person (normal mode) or at once (godmode).
5. **Run.** A step starts when every step it needs is done (`after`). Steps that do not need each other run side by side, within the lead cap. Each step is a delegation (P3-003, P7-003) to an agent, a team lead, or the person (human steps, P3-006), with its brief (P3-030, P7-011) and the context pack of the steps before it (P7-069).
6. **Check.** The step's check runs: tests, a file that must exist, the review gate, or the person. A failed check sends the step back to its agent once with the reason. A second failure stops the step and asks the person: try another agent, change the step, or stop. The compensation of P7-063 is offered for steps already done when the person stops.
7. **Report.** At the end ZenArch writes one report: each step with its agent, receipt, proof, time and cost (rolled up as in P7-006), and the plan board in its final state.

## The plan schema
```json
{
  "goal": "string",
  "steps": [
    {
      "id": "s1",
      "title": "short sentence",
      "role": "research | design | build | test | review | write | human | other",
      "who": { "kind": "agent | team | human | any", "id": "register id or team id, optional" },
      "after": ["ids of steps that must be done first"],
      "check": { "kind": "tests | file | review | human", "detail": "string" },
      "limits": { "minutes": 60, "attempts": 2 }
    }
  ]
}
```
- At most 20 steps, at most 2 attempts each, at most 8 hours for one step. Every `after` must name an earlier step: no loops.
- `who.kind: any` lets ZenArch choose at start: the agent with the best reliability score for that role (P6-153), then the free lead slot.
- Budgets (P5) apply to the whole plan; at the limit the plan pauses and asks.

## The plan board, not a node editor
The board asked for the idea of a visual workflow builder, seen from another side. A node editor (n8n style) asks the person to build the flow by hand: heavy for a weak PC and hard for a beginner. ZenArch draws the flow **from the goal** instead, and the person only corrects it.
- **Cards in stages.** One column per stage of the work, made from `after` (a step is one column right of the last step it needs). Each card: role icon, title, who, a state dot (waiting, running, checking, done, sent back, stopped) and its check.
- **Arrows** for `after`. Plain SVG, transform and opacity only; no graph library.
- **Live.** The board moves with the `op.*` events on the live stream. A running card shows the moving mark.
- **Edit by hand or by talking.** Drag, **+**, remove, or a chat sentence. Every change before acceptance is free; after acceptance it is an `op.change` that the person confirms.
- **Recipes.** A finished or accepted plan can be saved as a recipe (`control/recipes.json`): the steps with the goal words left as blanks. The goal box offers recipes as chips. Three come with ZenArch:
  - **Build a small app** (the "software factory" of the review): understand, design, build, test, review, report.
  - **Find and fix a bug**: reproduce, find the cause, fix, test, review.
  - **Research a topic**: questions, sources, summary with sources, review.
- **One click to the details.** A card opens its delegation tree (P7-008), its review panel (P7-024) and its replay timeline (P6-156).

## Files and contracts
| File | Change |
|---|---|
| `src/core/plan.ts` (new) | the plan schema (zod), `checkPlan` (limits, no loops, known ids), `stagesOf` (columns from `after`), `planToOperation` (pure) |
| `src/core/planner.ts` (new) | the planning request: the prompt from the handbook page `plans.md`, the facts, one retry, `ZEN-PLAN-01` |
| `src/core/recipes.ts` (new) | recipes in `control/recipes.json`: save, list, fill the blanks (pure parts) |
| `src/core/operations.ts`, `operation-runner.ts` | steps with `after` and `who`; side-by-side steps within the lead cap; the check and one send-back (P7-070 grows) |
| `src/server/plan-route.ts` (new) | `POST /api/plan` (goal to plan, streamed steps), `POST /api/plan/accept`, `POST /api/plan/change`, `GET /api/recipes` |
| `ui/src/components/PlanBoard.tsx` (new) | the board, the goal box, the recipe chips |
| `assets/assistant/handbook/plans.md` (new) | what a plan is, the schema in words, the three recipes |
| problem codes | `ZEN-PLAN-01` (the model gave no usable plan), `ZEN-PLAN-02` (a step failed twice), `ZEN-PLAN-03` (the plan reached its budget) |

## Limits
- No model: no plan. The goal box says so and offers the connect screen.
- ZenArch runs no shell line itself; a step's work is done by the agent it is given to.
- A plan never changes policy, budgets or the deny list, and never grants a permission.

## Tests
- `checkPlan` refuses loops, unknown `after`, too many steps, too many attempts.
- A fake model returns a plan; it is drawn in the right stages; accepted, two side-by-side steps start together within the lead cap.
- A step whose check fails is sent back once, then stops and asks.
- In godmode the plan starts without the accept card; in normal mode it waits.
- A recipe saved and filled gives the same plan with the new goal words.

## Split
P7-090 design (this page), P7-091 core plan and schema, P7-092 planner request, P7-093 runner with `after`, checks and send-back, P7-094 server routes, P7-095 plan board UI, P7-096 recipes, P7-097 handbook page and codes, P7-098 test: a goal to a report with a fake model and fake agents (milestone M7-F).
