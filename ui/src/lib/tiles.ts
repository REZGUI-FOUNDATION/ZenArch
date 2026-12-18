// The numbers of the stat tiles (#88): rows counted by state, split into sessions and agents. Pure.
import type { Kind, Row } from "./rows.ts";

export interface Tally { sessions: number; agents: number }

export function tally(rows: readonly Row[]): Record<Kind, Tally> {
  const out: Record<Kind, Tally> = { needs: { sessions: 0, agents: 0 }, working: { sessions: 0, agents: 0 }, stuck: { sessions: 0, agents: 0 }, idle: { sessions: 0, agents: 0 } };
  // An unknown row is not working: its state is old, so it is left out of the working count (P6-152).
  for (const r of rows) if (!(r.unknown === true && r.kind === "working")) out[r.kind][r.key.startsWith("s:") ? "sessions" : "agents"] += 1;
  return out;
}

/** How many rows are unknown: no end signal and silence past the quiet limit. */
export const unknownCount = (rows: readonly Row[]): number => rows.filter((r) => r.unknown === true).length;

/** The longest wait among the open asks, or undefined when none waits. */
export function oldestWait(waits: readonly number[]): number | undefined {
  return waits.length === 0 ? undefined : Math.max(...waits);
}
