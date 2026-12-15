# P5-004: cost per agent

Task [P5-004](../../tasks/phase-5.md), milestone M5-D. Status: design, written 15/12/2026 by the phase 5 cloud run.

## Problem
The board wants to know what each agent costs. Most users run agents on a subscription, so "cost" may mean money paid, API-equivalent value, tokens, or quota used. A made-up number is worse than none (rule 1). Milestone M5-D: every cell is a value, zero, or "not recorded" with the reason.

## Options
1. **Only what the tool reports itself.** Claude Code's status line payload carries a cost object [TO VERIFY the field names on https://code.claude.com/docs/en/statusline]; an agent company may report spend per agent [TO VERIFY per tool]. ZenArch shows that, labelled with its source.
2. **Estimate from tokens times a price table** kept in the repository. Needs a price list that changes often; every number becomes a guess.
3. **Quota share only:** the part of the 5-hour and 7-day limits each session used (already read from `rate_limits`).

## Recommendation: 1, with 3 as a second column
- One cell per agent and period: `value`, `currency or unit`, `source` (which signal), `kind` (`paid`, `api-equivalent`, `tokens`, `quota-share`).
- For a subscription user, the Claude Code figure is labelled "API-equivalent, not billed" [TO VERIFY the docs wording].
- When no signal exists: "not recorded" plus the reason (for example "this tool reports no cost").
- No price table in the code (option 2 is refused; the board confirmed it on 15/12/2026, question Q9).

## Entity changes
`statusline.mjs` saves the cost object next to `rate_limits` (same owner-only file, only these fields). A pure fold `costCells(records, from, to)` in `src/core/cost.ts`. Agent-company adapters may add a `cost` field to `AgentRow` (allow-listed in their normalizer).

## Security under the policy engine and rule 14
Read only. Cost data stays local, S1. Budgets (`src/core/budgets.ts`) may later use a cost cell as a metric; that change goes through the board.

## Tests
A status line payload with and without cost; a subscription payload labelled API-equivalent; an agent with no signal shows "not recorded" with its reason; sums per period are exact (integer cents or the tool's own unit).

## Split
Rows P5-017 to P5-020 in [tasks/phase-5.md](../../tasks/phase-5.md).
