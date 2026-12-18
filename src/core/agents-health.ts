// Agent health (P5-065, design docs/design/P5-062-one-cockpit.md). Pure: dates only, the clock is passed in.
import type { AgentCard } from "./agents-registry.ts";

/** ok: seen in time. stalled: last seen before interval + 1 day. manual: no alarm (does not listen, or no interval). unknown: never seen. */
export type AgentHealth = "ok" | "stalled" | "manual" | "unknown";
const DAY_MS = 86_400_000;
const MIN_MS = 60_000;

/** `today` is the clock's day; only its UTC date counts. A last_seen in the future counts as seen today. */
export function health(card: Pick<AgentCard, "lastSeen" | "listens" | "intervalMinutes">, today: Date): AgentHealth {
  if (card.listens === false || card.intervalMinutes === undefined) return "manual";
  if (card.lastSeen === undefined) return "unknown";
  const seen = Date.parse(`${card.lastSeen}T00:00:00Z`);
  const now = Date.parse(`${today.toISOString().slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(seen) || Number.isNaN(now)) return "unknown";
  return Math.max(0, now - seen) > card.intervalMinutes * MIN_MS + DAY_MS ? "stalled" : "ok";
}
