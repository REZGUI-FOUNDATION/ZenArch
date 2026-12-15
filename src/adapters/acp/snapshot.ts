// ACP sessions in the agent register (task P5-030, milestone M5-B; design docs/design/P5-002-acp-adapter.md).
// The register already lists agent-company agents from "orchestrator.agents" snapshots (core/agents.ts), so
// the ACP sessions ZenArch started join it the same way: one snapshot with source "acp", journaled only when
// it changes. The rows come from the ACP fold (fold.ts), so status stays signal-based (rule 13).
import { AGENTS_RECORD, type AgentRow, type AgentSnapshot } from "../../core/agents.ts";
import type { Journal, JournalRecord } from "../../core/journal.ts";
import { type AcpRow, foldAcp } from "./fold.ts";

export const ACP_SOURCE = "acp";

/** The register snapshot of the ACP sessions. Pure. */
export function acpSnapshot(rows: readonly AcpRow[]): AgentSnapshot {
  const agents = rows.map((r): AgentRow => {
    const row: AgentRow = {
      agent: r.session,
      name: r.agent ?? "ACP agent",
      state: r.state === "needs-you" ? "idle" : r.state,
      paused: false,
      ended: r.ended,
      nativeStatus: r.ended ? "exited" : r.state,
      lastHeartbeatAt: r.lastTs,
      openIssues: 0,
      liveRuns: r.state === "working" ? 1 : 0,
    };
    if (r.state === "needs-you") row.needsYou = { reason: "approval" };
    if (r.state === "stuck") {
      row.stuckReason = "error";
      if (r.error !== undefined) row.error = r.error;
    }
    return row;
  });
  return { company: ACP_SOURCE, companyName: "ACP agents", agents, pendingApprovals: rows.reduce((n, r) => n + r.waiting.length, 0) };
}

/** Keeps the ACP records of this process and journals the snapshot whenever it changes. */
export class AcpBoard {
  readonly #journal: Journal;
  readonly #records: JournalRecord[] = [];
  #last = "";

  constructor(journal: Journal) {
    this.#journal = journal;
  }

  note(record: JournalRecord): void {
    this.#records.push(record);
    const snapshot = acpSnapshot(foldAcp(this.#records));
    const key = JSON.stringify(snapshot.agents.map(({ lastHeartbeatAt: _, ...rest }) => rest));
    if (key === this.#last) return;
    this.#last = key;
    this.#journal.append(AGENTS_RECORD, snapshot, { source: ACP_SOURCE });
  }
}
