// When each tool of the network map last sent a signal (P1-051). Pure. Only signals the server already
// reports: the activity feed (interactive sessions) and each agent's last heartbeat (agent companies).
// The time the server polled a company (`seenAt`) is not a signal of the tool, so it is never used.
import type { Sitrep } from "./api.ts";
import type { ActivityItem } from "./activity.ts";
import { COMPANY_TOOL, SESSION_TOOL } from "./rows.ts";

/** A link flows while its tool sent a signal in the last minute. */
export const LIVE_MS = 60_000;

/** Tool key (a hub of the map) to the time (ms) of its latest signal; a hub with no signal is absent. */
export function lastContact(s: Sitrep, activity: readonly ActivityItem[] | undefined): Map<string, number> {
  const out = new Map<string, number>();
  const note = (key: string, iso: string | undefined) => {
    const t = iso === undefined ? NaN : Date.parse(iso);
    if (Number.isFinite(t) && t > (out.get(key) ?? 0)) out.set(key, t);
  };
  for (const x of activity ?? []) note(SESSION_TOOL, x.ts);
  for (const c of s.agents) for (const a of c.agents) note(`${COMPANY_TOOL}${c.source}`, a.lastHeartbeatAt); // per tool: one node for all its containers (board 15/12/2026)
  return out;
}

export const isLive = (at: number | undefined, now: number): boolean => at !== undefined && now - at <= LIVE_MS && now - at > -LIVE_MS;
