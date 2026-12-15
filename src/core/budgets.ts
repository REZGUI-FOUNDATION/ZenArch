// Budgets (task P4-039, design docs/design/P4-006-budgets-secret-check.md). Pure: rules and counters in,
// the rules that fired out. A "warn" budget adds a line for the human; a "stop" budget makes the policy
// engine deny the session's next permission request (wired in P4-041). ZenArch never kills a process.
// For each metric and action, the most specific matching rule applies (agent and project, agent, project,
// none), so a project can loosen or tighten the general rule; on a tie the lowest limit wins.
// Money is not a metric: no cost is recorded (P5-004 decides how cost is shown).
// Default (board 15/12/2026, Q5, task P4-042): no stop budget; one warn-only line at 80 % of the 5-hour
// limit when the status line reports it. A rule the human writes for that metric replaces the default.

export const METRICS = ["tool-calls", "minutes", "limit-5h-percent"] as const;
export type Metric = (typeof METRICS)[number];
export type BudgetAction = "warn" | "stop";

export interface BudgetRule { agent?: string; project?: string; metric: Metric; limit: number; action: BudgetAction }
/** What one session has used so far. A metric that is not recorded is left out. */
export interface Counters { agent?: string; project?: string; values: Partial<Record<Metric, number>> }
export interface BudgetHit { rule: BudgetRule; value: number }

function specificity(rule: BudgetRule, c: Counters): number {
  if (rule.agent !== undefined && rule.agent !== c.agent) return -1;
  if (rule.project !== undefined && rule.project !== c.project) return -1;
  return (rule.agent !== undefined ? 2 : 0) + (rule.project !== undefined ? 1 : 0);
}

/** The budgets reached (value at or over the limit), split into warn and stop. */
export function overBudget(rules: readonly BudgetRule[], counters: Counters): { warn: BudgetHit[]; stop: BudgetHit[] } {
  const chosen = new Map<string, { rule: BudgetRule; score: number }>();
  for (const rule of rules) {
    const score = specificity(rule, counters);
    if (score < 0) continue;
    const key = `${rule.metric}:${rule.action}`;
    const best = chosen.get(key);
    if (!best || score > best.score || (score === best.score && rule.limit < best.rule.limit)) chosen.set(key, { rule, score });
  }
  const out: { warn: BudgetHit[]; stop: BudgetHit[] } = { warn: [], stop: [] };
  for (const { rule } of chosen.values()) {
    const value = counters.values[rule.metric];
    if (value !== undefined && value >= rule.limit) out[rule.action].push({ rule, value });
  }
  return out;
}

/** "tool-calls 120 of 100 (project site)", for the audit and the "needs you" line. */
export function describeHit(hit: BudgetHit): string {
  const scope = [hit.rule.agent !== undefined ? `agent ${hit.rule.agent}` : "", hit.rule.project !== undefined ? `project ${hit.rule.project}` : ""].filter(Boolean).join(", ");
  return `${hit.rule.metric} ${hit.value} of ${hit.rule.limit}${scope ? ` (${scope})` : ""}`;
}

/** The budgets that apply before the human sets any: warn only, never stop. */
export const DEFAULT_BUDGETS: readonly BudgetRule[] = Object.freeze([{ metric: "limit-5h-percent", limit: 80, action: "warn" }]);

/** The human's rules, plus each default whose metric they did not set. */
export function withDefaultBudgets(rules: readonly BudgetRule[]): BudgetRule[] {
  return [...rules, ...DEFAULT_BUDGETS.filter((d) => !rules.some((r) => r.metric === d.metric))];
}

/** The warn line for the shared 5-hour limit, or none when it is not reported or under the budget. */
export function quotaWarning(fiveHourPct: number | undefined, rules: readonly BudgetRule[] = []): string | undefined {
  if (fiveHourPct === undefined) return undefined;
  const hit = overBudget(withDefaultBudgets(rules).filter((r) => r.metric === "limit-5h-percent" && r.agent === undefined && r.project === undefined), { values: { "limit-5h-percent": fiveHourPct } });
  const top = [...hit.stop, ...hit.warn][0];
  return top ? `5-hour limit at ${Math.round(fiveHourPct)} % (budget ${top.rule.action} at ${top.rule.limit} %)` : undefined;
}
