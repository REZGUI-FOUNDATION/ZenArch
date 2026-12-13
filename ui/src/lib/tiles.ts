// The numbers of the stat tiles (#88): rows counted by state, split into sessions and agents. Pure.
import type { Kind, Row } from "./rows.ts";

export interface Tally { sessions: number; agents: number }

export function tally(rows: readonly Row[]): Record<Kind, Tally> {
  const out: Record<Kind, Tally> = { needs: { sessions: 0, agents: 0 }, working: { sessions: 0, agents: 0 }, stuck: { sessions: 0, agents: 0 }, idle: { sessions: 0, agents: 0 } };
  for (const r of rows) out[r.kind][r.key.startsWith("s:") ? "sessions" : "agents"] += 1;
  return out;
}

/** The longest wait among the open asks, or undefined when none waits. */
export function oldestWait(waits: readonly number[]): number | undefined {
  return waits.length === 0 ? undefined : Math.max(...waits);
}
