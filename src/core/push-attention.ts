// Which alerts may send a push (task P6-008, board decision P2-090 in docs/design/P2-decisions.md section 6). The
// attention level of each alert says whether it notifies at all (`DELIVERY[level].notify`: critical, decision and
// important do; info and background never do), and the quiet hours say whether it goes now or waits for the digest
// (`routeAt`, the same `route()` the cockpit uses: only critical passes, or down to the level the human chose). The
// push counts only what may go now, so an alert held back by the quiet hours is sent when they end, as the one push
// the growth of the count makes. Pure: alerts, quiet hours and time in, a count and the top level out.
import { DELIVERY, rank } from "./attention.ts";
import type { Alert, AttentionLevel } from "./attention.ts";
import { routeAt } from "./quiet-hours.ts";
import type { QuietHours } from "./quiet-hours.ts";

export type Urgency = "high" | "normal" | "low";

/** How urgent the push service should treat the push (RFC 8030, section 5.3): by the highest level that is in it. */
export const URGENCY: Readonly<Record<string, Urgency>> = { critical: "high", decision: "normal", important: "low" };

export interface Counted { count: number; top?: AttentionLevel }

/** The alerts that may push now: the level notifies and the quiet hours let it through. */
export function pushable(alerts: readonly Alert[], quiet: QuietHours, at: Date): Alert[] {
  return alerts.filter((a) => DELIVERY[a.level].notify && routeAt(quiet, a.level, at) === "now");
}

/** How many alerts may push now, and the highest level among them. */
export function countPushable(alerts: readonly Alert[], quiet: QuietHours, at: Date): Counted {
  const list = pushable(alerts, quiet, at);
  let top: AttentionLevel | undefined;
  for (const a of list) if (top === undefined || rank(a.level) < rank(top)) top = a.level;
  return top === undefined ? { count: 0 } : { count: list.length, top };
}

export const urgencyOf = (top: AttentionLevel | undefined): Urgency => (top === undefined ? "normal" : (URGENCY[top] ?? "normal"));
