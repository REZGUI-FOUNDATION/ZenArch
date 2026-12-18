// One row per live session and per live agent (layout A, the rows above the report). Pure.
// The order is stable: needs you, stuck, working, idle; then by name, then by id.
import type { Sitrep } from "./api.ts";
import { companyAgentId } from "./register.ts";
import { sessionId } from "./lead-mark.ts";
import type { Protection } from "./protection.ts";
import type { RegisterRow } from "./register.ts";

export type Kind = "needs" | "stuck" | "working" | "idle";

export interface Row {
  key: string;
  name: string;
  /** Model of a session, or the company of an agent. */
  where?: string;
  /** Short id of a session, shown in mono. */
  id?: string;
  /** Full id of a session (agents have none): what the chat is addressed to. */
  session?: string;
  kind: Kind;
  paused: boolean;
  /** The reason in words when it is stuck. */
  note?: string;
  /** A session's blocker as the server wrote it; show it through blockerText. */
  blocker?: string;
  /** The container on the network map: the project folder of a session, the company name of an agent. */
  group?: string;
  /** Sessions only: the full folder path (P1-092), which keeps apart two folders of the same name; shown only in a title. */
  folder?: string;
  /** The tool this row comes from, a node on the first ring of the network map: SESSION_TOOL, or `agents:<source>`. */
  tool: string;
  /** Agents only: the row key of the agent it reports to, as the orchestrator gave it (never guessed). Absent for a top agent. */
  reportsTo?: string;
  /** Sessions only: the protection level the server read from the hooks seen in its journal (P6-151). */
  protection?: Protection;
  /** No end signal and silence past the quiet limit (P6-152): drawn dashed, and never counted as working. */
  unknown?: true;
  /** The time of its last signal, for "unknown, last signal ...". */
  lastSignal?: string;
  /** Agents only: the id of the container the agent lives in (an agent company for an orchestrator), so two containers of one tool never mix. */
  container?: string;
}

/** An unknown row keeps its state word; only the map and the counts treat it apart. A row that waits for you is not
 *  silent by chance: its pending request is the signal, so it is never marked unknown. */
function markUnknown(row: Row, reg: RegisterRow | undefined): void {
  if (reg === undefined) return;
  if (reg.lastSignal !== undefined) row.lastSignal = reg.lastSignal;
  if (reg.heartbeat === "unknown" && reg.lastSignal !== undefined && row.kind !== "needs") row.unknown = true;
}

/** Tool key of live interactive agent sessions (the role; the screen names it through i18n). */
export const SESSION_TOOL = "session";
/** Tool key of the agent company that an adapter reads (the source name is the adapter's own). */
export const COMPANY_TOOL = "agents:";

const RANK: Record<Kind, number> = { needs: 0, stuck: 1, working: 2, idle: 3 };

/** `reg`: the register by id (GET /api/agents), which carries the protection level of each session. */
export function toRows(s: Sitrep, reg?: ReadonlyMap<string, RegisterRow>): Row[] {
  const rows: Row[] = [];
  for (const x of s.sessions) {
    if (x.ended) continue;
    const row: Row = { key: `s:${x.session}`, name: x.project ?? x.session.slice(0, 8), id: x.session.slice(0, 8), session: x.session, tool: SESSION_TOOL, kind: x.ask ? "needs" : x.state, paused: false };
    if (x.model !== undefined) row.where = x.model;
    if (x.blocker !== undefined) row.blocker = x.blocker;
    if (x.project !== undefined) row.group = x.project;
    if (x.path !== undefined) row.folder = x.path;
    const level = reg?.get(sessionId(x.session))?.protection;
    if (level !== undefined) row.protection = level;
    markUnknown(row, reg?.get(sessionId(x.session)));
    rows.push(row);
  }
  for (const c of s.agents) {
    for (const a of c.agents) {
      if (a.ended) continue;
      const row: Row = { key: `a:${c.source}:${c.company}:${a.agent}`, name: a.name, where: c.companyName ?? c.company, group: c.companyName ?? c.company, tool: COMPANY_TOOL + c.source, container: c.company, kind: a.needsYou ? "needs" : a.state, paused: a.paused };
      if (a.reportsTo) row.reportsTo = `a:${c.source}:${c.company}:${a.reportsTo}`;
      if (a.state === "stuck" && a.error !== undefined) row.note = a.error;
      markUnknown(row, reg?.get(companyAgentId(c.company, a.agent)));
      rows.push(row);
    }
  }
  return rows.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.name.localeCompare(b.name) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Rows to show in full, and the idle ones folded into one line when there are many. */
export function fold(rows: Row[], maxIdle = 6): { shown: Row[]; idle: Row[] } {
  const idle = rows.filter((r) => r.kind === "idle");
  if (idle.length <= maxIdle) return { shown: rows, idle: [] };
  return { shown: rows.filter((r) => r.kind !== "idle"), idle };
}
