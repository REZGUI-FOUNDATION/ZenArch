// TEMPLATE: turn your tool's reply into ZenArch's AgentSnapshot. Allow-list: copy only the fields you name,
// never the whole object, so a new field in the tool (a key, a prompt) never reaches the journal.
import type { AgentRow, AgentSnapshot } from "../../src/core/agents.ts";

/** Your tool's status words mapped to ZenArch's three states. Anything unknown is idle, never "working". */
const STATES: Record<string, AgentRow["state"]> = { busy: "working", running: "working", failed: "stuck", idle: "idle" };

export function toSnapshot(company: string, reply: unknown): AgentSnapshot {
  const list = Array.isArray((reply as { agents?: unknown })?.agents) ? (reply as { agents: unknown[] }).agents : [];
  const agents: AgentRow[] = [];
  for (const raw of list) {
    const a = raw as Record<string, unknown>;
    if (typeof a["id"] !== "string" || typeof a["name"] !== "string") continue;
    const status = typeof a["status"] === "string" ? a["status"] : "unknown";
    const row: AgentRow = { agent: a["id"], name: a["name"].slice(0, 80), state: STATES[status] ?? "idle", paused: false, ended: status === "deleted", nativeStatus: status.slice(0, 40), openIssues: 0, liveRuns: status === "running" ? 1 : 0 };
    if (row.state === "stuck") {
      row.stuckReason = "error";
      if (typeof a["error"] === "string") row.error = a["error"].slice(0, 100);
    }
    agents.push(row);
  }
  return { company, agents, pendingApprovals: 0 };
}
