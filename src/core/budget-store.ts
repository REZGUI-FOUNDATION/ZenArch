// Budget rules in the control state (task P4-041, design docs/design/P4-006-budgets-secret-check.md): one
// document, <home>/control/budgets.json. Same rule as autonomy: only the human changes it, a change from any
// other source is refused and audited (`budgets.refused`), and each accepted change is audited (`budgets.change`).
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { METRICS } from "./budgets.ts";
import type { BudgetRule } from "./budgets.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";

export const BUDGETS_DOC = "budgets";
const NAME = z.string().min(1).max(200);
const Rule = z.object({ agent: NAME.optional(), project: NAME.optional(), metric: z.enum(METRICS), limit: z.number().positive().finite(), action: z.enum(["warn", "stop"]) }).strict();
const Rules = z.array(Rule).max(200);

/** One rule in plain words, for the audit and the list: "tool-calls 500 stop (project site)". */
export function describeRule(rule: BudgetRule): string {
  const scope = [rule.agent !== undefined ? `agent ${rule.agent}` : "", rule.project !== undefined ? `project ${rule.project}` : ""].filter(Boolean).join(", ");
  return `${rule.metric} ${rule.limit} ${rule.action}${scope ? ` (${scope})` : ""}`;
}

/** The saved rules; none when the file is missing. A damaged file throws: no rule is guessed. */
export function readBudgets(home: string): BudgetRule[] {
  const raw = readDoc(home, BUDGETS_DOC);
  if (raw === undefined) return [];
  const parsed = z.object({ v: z.literal(1), rules: Rules }).safeParse(raw);
  if (!parsed.success) throw new Error(`the budget rules are damaged: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return parsed.data.rules as BudgetRule[];
}

/** Replace the rules. Only the human may; the caller proves it (write route checks). */
export function saveBudgets(home: string, source: Source, rules: unknown, now: Date = new Date()): BudgetRule[] {
  const audit = new AuditLog(home);
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "budgets.refused", detail: { reason: "only the human changes budgets" } }, { at: now });
    throw new Error(`budgets can only be changed by the human, not by ${source.kind}`);
  }
  const parsed = Rules.safeParse(rules);
  if (!parsed.success) throw new Error(`invalid budget rules: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  const before = readBudgets(home);
  writeDoc(home, BUDGETS_DOC, { v: 1, rules: parsed.data } as { v: number });
  audit.append({ actor: who, action: "budgets.change", detail: { before: before.map(describeRule), after: (parsed.data as BudgetRule[]).map(describeRule) } }, { at: now });
  return parsed.data as BudgetRule[];
}
