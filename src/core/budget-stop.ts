// The stop budgets (task P4-041, design docs/design/P4-006-budgets-secret-check.md). The hooks cannot fold the
// journal on every call, so the server does it every few seconds: it counts each session (budget-counters.ts),
// checks the human's rules (budgets.ts) and writes the sessions that are over a `stop` budget to
// <home>/control/budget-stops.json. The policy hooks read that one small file and the engine denies the
// session's next request with the reason. Each new stop is one audit entry `budget.stop`. ZenArch never kills a
// process, and a budget only adds a refusal: it can never allow what the engine denies.
import { sessionCounters } from "./budget-counters.ts";
import { readBudgets } from "./budget-store.ts";
import { describeHit, overBudget } from "./budgets.ts";
import { readDoc, writeDoc } from "./control.ts";
import { Journal, utcDay } from "./journal.ts";

export const STOPS_DOC = "budget-stops";
/** The file the hooks read stays under this many bytes: at most MAX_STOPS entries of MAX_REASON characters. */
export const MAX_STOPS = 100;
export const MAX_REASON = 200;
const TICK_MS = 10_000;

export type StopAudit = (entry: { action: string; target?: string; detail?: unknown }) => void;
export interface Stops { [agent: string]: string }

function previous(home: string): Stops {
  const raw = readDoc(home, STOPS_DOC) as { v?: unknown; stops?: unknown } | undefined;
  if (raw?.v !== 1 || typeof raw.stops !== "object" || raw.stops === null) return {};
  return Object.fromEntries(Object.entries(raw.stops).filter((e): e is [string, string] => typeof e[1] === "string"));
}

/**
 * Recompute the stops from today's and yesterday's journal (UTC), write the document when it changed and audit
 * each new stop once. `fiveHourPct` is the shared 5-hour limit, when the status line reports it. Returns the stops.
 */
export function refreshBudgetStops(home: string, now: Date, audit: StopAudit, fiveHourPct?: number): Stops {
  const rules = readBudgets(home).filter((r) => r.action === "stop");
  const before = previous(home);
  const next: Stops = {};
  if (rules.length > 0) {
    const journal = new Journal(home);
    const records = [utcDay(new Date(now.getTime() - 86_400_000)), utcDay(now)].flatMap((day) => journal.read(day).records);
    for (const [session, counters] of sessionCounters(records, now)) {
      if (Object.keys(next).length >= MAX_STOPS) break;
      const values = fiveHourPct === undefined ? counters.values : { ...counters.values, "limit-5h-percent": fiveHourPct };
      const hit = overBudget(rules, { ...counters, agent: `session:${session}`, values }).stop[0];
      if (hit !== undefined) next[`session:${session}`] = `budget reached: ${describeHit(hit)}`.slice(0, MAX_REASON);
    }
  }
  const same = JSON.stringify(next) === JSON.stringify(before);
  if (!same) writeDoc(home, STOPS_DOC, { v: 1, stops: next } as { v: number });
  for (const [agent, reason] of Object.entries(next)) if (before[agent] === undefined) audit({ action: "budget.stop", target: agent, detail: { reason } });
  return next;
}

/** Run refreshBudgetStops now and every few seconds. A failure never stops the server. */
export function startBudgetStops(home: string, audit: StopAudit, fiveHourPct: () => number | undefined = () => undefined, everyMs: number = TICK_MS): { stop(): void } {
  const run = (): void => {
    try {
      refreshBudgetStops(home, new Date(), audit, fiveHourPct());
    } catch {
      // the next tick tries again; a damaged rules file leaves the last stops as they were
    }
  };
  run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
