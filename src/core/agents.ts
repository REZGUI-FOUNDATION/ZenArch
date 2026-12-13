// Agents of an agent company (an orchestrator): the generic row every orchestrator adapter writes,
// and a pure fold that keeps the latest snapshot per source and company. No file access, no clock.
// An adapter journals one record of type "orchestrator.agents" whose data is an AgentSnapshot.
// The states are the three of UI decision R-40 (working, idle, stuck); "needs you" stays a separate flag.

import type { JournalRecord } from "./journal.ts";
import type { SessionState } from "./status.ts";

export const AGENTS_RECORD = "orchestrator.agents";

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
}

function isSnapshot(data: unknown): data is AgentSnapshot {
  if (typeof data !== "object" || data === null) return false;
  const d = data as Record<string, unknown>;
  return typeof d["company"] === "string" && Array.isArray(d["agents"]) && typeof d["pendingApprovals"] === "number";
}

/** The latest snapshot per source and company, in order of first appearance. Malformed records are skipped. */
export function foldAgents(records: Iterable<JournalRecord>): CompanyAgents[] {
  const latest = new Map<string, CompanyAgents>();
  for (const record of records) {
    if (record.type !== AGENTS_RECORD || !isSnapshot(record.data)) continue;
    const source = record.source ?? "unknown";
    const key = `${source}\u0000${record.data.company}`;
    const prev = latest.get(key);
    if (prev && prev.seenAt > record.ts) continue;
    latest.set(key, { source, seenAt: record.ts, ...record.data });
  }
  return [...latest.values()];
}
