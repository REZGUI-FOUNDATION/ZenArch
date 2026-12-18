// The centre glow of the network map (board 15/12/2026): one overall state for everything ZenArch watches,
// the most urgent wins. Pure, no DOM. Only real signals: the rows of the situation report and the recorded quota.
import type { AutoRun, QuotaCell } from "./api.ts";
import type { Kind, Row } from "./rows.ts";

/** The row states, plus `autorun`: the assistant carries tasks on its own without the board (a night run is one example). */
export type Glow = Kind | "autorun";

/** A quota window at or above this percent, not reset yet, is near the limit. */
export const QUOTA_NEAR = 90;

/** True when a recorded quota window is at QUOTA_NEAR or above and its reset time has not passed. */
export function quotaNear(q: QuotaCell, now: number): boolean {
  if (!q.recorded) return false;
  const near = (pct: number | undefined, resets: string | undefined) =>
    pct !== undefined && pct >= QUOTA_NEAR && !(resets !== undefined && Date.parse(resets) <= now);
  return near(q.fiveHourPct, q.fiveHourResetsAt) || near(q.sevenDayPct, q.sevenDayResetsAt);
}

/**
 * Red (needs) when something waits for the human or an agent reports an error; yellow (stuck) when something
 * is stuck or the quota is near its limit; blue (autorun) only when `autorun` is a real signal that the assistant runs
 * tasks on its own (autoRunning, P1-089); green (working) when work runs; grey (idle) otherwise.
 */
/** True while the report lists an auto run whose `until` has not passed (a run with no end goes stale on its own). */
export function autoRunning(runs: readonly Pick<AutoRun, "until">[] | undefined, now: number): boolean {
  return (runs ?? []).some((r) => Date.parse(r.until) > now);
}

export function overall(rows: readonly Row[], quota: QuotaCell, now: number, autorun = false): Glow {
  if (rows.some((r) => r.kind === "needs" || (r.kind === "stuck" && r.note !== undefined))) return "needs";
  if (rows.some((r) => r.kind === "stuck") || quotaNear(quota, now)) return "stuck";
  if (autorun) return "autorun";
  if (rows.some((r) => r.kind === "working" && r.unknown !== true)) return "working"; // unknown is not working (P6-152)
  return "idle";
}
