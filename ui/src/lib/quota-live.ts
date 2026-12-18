// The quota as it holds now (board 18/12/2026): a window whose reset time has passed shows no percent, only "reset at ...;
// no newer reading yet", because the figure is from before the reset. The server does the same when it builds the report
// (src/core/sitrep.ts quotaCell); the page does it again because a report stays on screen after its windows reset. Pure.
import type { QuotaCell } from "./api.ts";

export function liveQuota(q: QuotaCell, now: number): QuotaCell {
  if (!q.recorded) return q;
  const out = { ...q };
  if (out.fiveHourResetsAt !== undefined && Date.parse(out.fiveHourResetsAt) <= now) delete out.fiveHourPct;
  if (out.sevenDayResetsAt !== undefined && Date.parse(out.sevenDayResetsAt) <= now) delete out.sevenDayPct;
  return out;
}

/** True when the window's reset time has passed. */
export const resetPast = (resets: string | undefined, now: number): boolean => resets !== undefined && Date.parse(resets) <= now;
