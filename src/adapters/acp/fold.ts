// ACP session states (task P5-027, design docs/design/P5-002-acp-adapter.md). Pure: no files, no clock.
// The ACP plugin (later rows) journals what happens on its stdio JSON-RPC link with an agent; this fold turns
// those records into working / idle / stuck / needs-you. Status comes from protocol signals only (rule 13).
// Protocol facts (read 15/12/2026 on GitHub, agentclientprotocol/agent-client-protocol, docs/protocol/v1):
// the client sends session/prompt and gets a reply with a stopReason ("end_turn", "cancelled" and others);
// the agent sends session/update notifications and asks session/request_permission.
import type { JournalRecord } from "../../core/journal.ts";

/** Journal types the ACP plugin writes. */
export const ACP = {
  start: "acp.start", // { session, agent, folder }
  prompt: "acp.prompt", // { session }
  update: "acp.update", // { session, kind, toolStatus? }
  permission: "acp.permission", // { session, request }
  answered: "acp.permission-answered", // { session, request, outcome }
  stop: "acp.stop", // { session, stopReason }
  error: "acp.error", // { session, message }
  exit: "acp.exit", // { session, code }
} as const;

export type AcpState = "working" | "idle" | "stuck" | "needs-you";

export interface AcpRow {
  session: string;
  agent?: string;
  state: AcpState;
  /** Open permission requests (ids). */
  waiting: string[];
  lastTs: string;
  stopReason?: string;
  error?: string;
  ended: boolean;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.length > 0 && v.length <= 200 ? v : undefined);

/** One row per ACP session, in order of first appearance. Records of other types and malformed ones are skipped. */
export function foldAcp(records: Iterable<JournalRecord>): AcpRow[] {
  const rows = new Map<string, AcpRow>();
  for (const r of records) {
    if (!r.type.startsWith("acp.") || typeof r.data !== "object" || r.data === null) continue;
    const d = r.data as Record<string, unknown>;
    const session = str(d["session"]);
    if (session === undefined) continue;
    let row = rows.get(session);
    if (row === undefined) {
      row = { session, state: "idle", waiting: [], lastTs: r.ts, ended: false };
      rows.set(session, row);
    }
    row.lastTs = r.ts;
    switch (r.type) {
      case ACP.start: {
        const agent = str(d["agent"]);
        if (agent !== undefined) row.agent = agent;
        row.state = "idle";
        row.ended = false;
        break;
      }
      case ACP.prompt:
      case ACP.update:
        if (row.state !== "needs-you" && !row.ended) row.state = "working";
        delete row.error;
        break;
      case ACP.permission: {
        const id = str(d["request"]);
        if (id !== undefined && !row.waiting.includes(id)) row.waiting.push(id);
        row.state = "needs-you";
        break;
      }
      case ACP.answered: {
        row.waiting = row.waiting.filter((w) => w !== d["request"]);
        if (row.waiting.length === 0 && !row.ended) row.state = "working";
        break;
      }
      case ACP.stop: {
        const reason = str(d["stopReason"]);
        if (reason !== undefined) row.stopReason = reason;
        row.waiting = [];
        row.state = "idle";
        break;
      }
      case ACP.error: {
        row.error = typeof d["message"] === "string" && d["message"] !== "" ? d["message"].slice(0, 100) : "error";
        row.state = "stuck";
        break;
      }
      case ACP.exit:
        row.ended = true;
        row.waiting = [];
        if (row.state !== "stuck") row.state = "idle";
        break;
    }
  }
  return [...rows.values()];
}
