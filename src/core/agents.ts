// Agents of an agent company (an orchestrator): the generic row every orchestrator adapter writes,
// and a pure fold that keeps the latest snapshot per source and company, and marks a source unreachable
// between an "orchestrator.unreachable" record and the next snapshot or "orchestrator.reachable" record. No file access, no clock.
// An adapter journals one record of type "orchestrator.agents" whose data is an AgentSnapshot.
// The states are the three of UI decision R-40 (working, idle, stuck); "needs you" stays a separate flag.

import type { JournalRecord } from "./journal.ts";
import type { SessionState } from "./status.ts";

export const AGENTS_RECORD = "orchestrator.agents";
/** An adapter could not reach its agent company (data: { message }); written once per outage. */
export const UNREACHABLE_RECORD = "orchestrator.unreachable";
/** The first good poll after an outage (task P4-054); a snapshot record also ends an outage. */
export const REACHABLE_RECORD = "orchestrator.reachable";

export interface AgentRow {
  /** Agent id inside its orchestrator. */
  agent: string;
  name: string;
  role?: string;
  title?: string;
  /** Id of the agent it reports to, when the orchestrator has an org chart. */
  reportsTo?: string;
  state: SessionState;
  stuckReason?: "error";
  /** Short error text from the orchestrator, at most 100 characters. */
  error?: string;
  paused: boolean;
  needsYou?: { reason: "approval" };
  ended: boolean;
  /** The status word exactly as the orchestrator gave it. */
  nativeStatus: string;
  lifecycle?: string;
  lastHeartbeatAt?: string;
  /** Open issues (not done or cancelled) assigned to this agent. */
  openIssues: number;
  /** Runs of this agent that are queued or running. */
  liveRuns: number;
  /** Issues assigned to this agent that the orchestrator marked done, when the adapter counts them (the track record). */
  doneIssues?: number;
}

export interface AgentSnapshot {
  company: string;
  companyName?: string;
  agents: AgentRow[];
  /** Approvals that wait for the human in this company. */
  pendingApprovals: number;
}

export interface CompanyAgents extends AgentSnapshot {
  source: string;
  /** When the snapshot was journaled (ISO). */
  seenAt: string;
  /** Set while the adapter cannot reach this source: when the outage began (ISO). */
  unreachableSince?: string;
}

function isSnapshot(data: unknown): data is AgentSnapshot {
  if (typeof data !== "object" || data === null) return false;
  const d = data as Record<string, unknown>;
  return typeof d["company"] === "string" && Array.isArray(d["agents"]) && typeof d["pendingApprovals"] === "number";
}

/** The latest snapshot per source and company, in order of first appearance. Malformed records are skipped. */
export function foldAgents(records: Iterable<JournalRecord>): CompanyAgents[] {
  const latest = new Map<string, CompanyAgents>();
  const down = new Map<string, string>();
  for (const record of records) {
    const source = record.source ?? "unknown";
    if (record.type === UNREACHABLE_RECORD) {
      if (!down.has(source)) down.set(source, record.ts);
      continue;
    }
    if (record.type === REACHABLE_RECORD) down.delete(source);
    if (record.type !== AGENTS_RECORD || !isSnapshot(record.data)) continue;
    down.delete(source);
    const key = `${source}\u0000${record.data.company}`;
    const prev = latest.get(key);
    if (prev && prev.seenAt > record.ts) continue;
    latest.set(key, { source, seenAt: record.ts, ...record.data });
  }
  return [...latest.values()].map((c) => (down.has(c.source) ? { ...c, unreachableSince: down.get(c.source)! } : c));
}
