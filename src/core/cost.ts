// Cost per agent (task P5-018, design docs/design/P5-004-cost-per-agent.md). Pure: no files, no clock.
// Every cell is a value with its unit, source and kind, or "not recorded" with the reason. No price table
// and no guess (rule 1): a value comes only from a signal the tool itself sends.
//   kind "estimate": Claude Code's status line cost.total_cost_usd, an "Estimated session cost in USD,
//   computed client-side at list price" that "May differ from your actual bill" (docs, read 15/12/2026:
//   https://code.claude.com/docs/en/statusline). For a subscription user it is not money paid.
import type { CompanyAgents } from "./agents.ts";

export type CostCell =
  | { recorded: true; value: number; unit: "USD"; kind: "estimate"; source: string }
  | { recorded: false; reason: string };

export interface CostRow { agent: string; source: string; cell: CostCell }

/** The cost cell of one Claude Code session from its saved status line (or undefined when none was saved). */
export function sessionCost(line: unknown): CostCell {
  if (typeof line !== "object" || line === null) return { recorded: false, reason: "no status line from this session yet" };
  const v = (line as Record<string, unknown>)["costUsd"];
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return { recorded: false, reason: "the status line sent no cost" };
  return { recorded: true, value: v, unit: "USD", kind: "estimate", source: "Claude Code status line (list price estimate)" };
}

/** One row per agent of each agent company: no adapter reports cost yet, so each says so. */
export function companyCosts(companies: readonly CompanyAgents[]): CostRow[] {
  const rows: CostRow[] = [];
  for (const c of companies) for (const a of c.agents) if (!a.ended) rows.push({ agent: `${c.companyName ?? c.company}/${a.name}`, source: c.source, cell: { recorded: false, reason: `${c.source} reports no cost per agent to ZenArch` } });
  return rows;
}

/** Sum of the recorded cells, in cents rounded once at the end; undefined when none is recorded. */
export function totalUsd(cells: readonly CostCell[]): number | undefined {
  const values = cells.filter((c): c is Extract<CostCell, { recorded: true }> => c.recorded).map((c) => c.value);
  if (values.length === 0) return undefined;
  return Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
}
