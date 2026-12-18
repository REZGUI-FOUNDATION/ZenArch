// The agent register (P3-002, P3-023, P3-024): every agent ZenArch can see, from what the adapters already
// report, with a heartbeat read from the last signal only (rule 13). Pure: nothing is stored or called
// here. Taking delegated work needs a human mark (P3-025); queues come from the task fold (queueFor, P3-026).
import type { CompanyAgents } from "./agents.ts";
import type { BotProfile } from "./bot-profile.ts";
import type { Silence, SessionRow } from "./status.ts";
import type { Task } from "./tasks.ts";

export interface RegisterRow {
  /** `session:<id>` for an interactive session, `agent:<company>/<agent>` for an agent-company agent, `bot:<id>` for a bot (P6-062). */
  id: string;
  kind: "session" | "company-agent" | "bot";
  /** The journal source that reported it (the adapter id); for a bot, its channel. */
  tool: string;
  name: string;
  /** The agent company, for a company agent. */
  container?: string;
  /** The project folder name, for a session. */
  project?: string;
  /** The time of the last signal (ISO), when there is one. */
  lastSignal?: string;
  ended: boolean;
  /** A session's silence from the status reducer: the one source of its heartbeat past the live limit (audit 2.5). */
  silence?: Silence;
}

/** The journal source of the session rows (the status reducer reads this source only). */
const SESSION_SOURCE = "claude-code";

/** `unknown` (P6-152): no end signal came and the silence passed the quiet limit. Silence is not an end: only an end
 *  signal (a session end, an ended row) makes a row `gone`. `probably-closed` (audit 2.5): a session with no signal
 *  for PROBABLY_CLOSED_MS (status.ts) and no end signal; it is not counted as working, stuck or needing the human. */
export type Heartbeat = "live" | "quiet" | "unknown" | "probably-closed" | "gone";
/** A signal in the last 2 minutes is live; up to 15 minutes, quiet; older, or no signal time at all, unknown. Display only. */
export const LIVE_MS = 2 * 60_000;
export const QUIET_MS = 15 * 60_000;

/** One row per session, per company agent and per bot, in the order given. A bot's last signal is its
 *  channel's (`signals`, from bots.ts channelSignals). Pure. */
export function buildRegister(sessions: readonly SessionRow[], companies: readonly CompanyAgents[], bots: readonly BotProfile[] = [], signals: ReadonlyMap<string, string> = new Map()): RegisterRow[] {
  const rows: RegisterRow[] = sessions.map((s) => ({
    id: `session:${s.session}`,
    kind: "session",
    tool: SESSION_SOURCE,
    name: s.project ?? s.session.slice(0, 8),
    ...(s.project === undefined ? {} : { project: s.project }),
    lastSignal: s.lastTs,
    ended: s.ended,
    ...(s.silence === undefined ? {} : { silence: s.silence }),
  }));
  for (const c of companies) {
    for (const a of c.agents) {
      rows.push({
        id: `agent:${c.company}/${a.agent}`,
        kind: "company-agent",
        tool: c.source,
        name: a.name,
        container: c.companyName ?? c.company,
        ...(a.lastHeartbeatAt === undefined ? {} : { lastSignal: a.lastHeartbeatAt }),
        ended: a.ended,
      });
    }
  }
  for (const b of bots) {
    const last = signals.get(b.channel);
    rows.push({ id: `bot:${b.id}`, kind: "bot", tool: b.channel, name: b.name, ...(last === undefined ? {} : { lastSignal: last }), ended: false });
  }
  return rows;
}

/** The heartbeat of a row at `now`. An ended row is gone; one with no valid signal time, or silent past the quiet limit
 *  with no end signal, is unknown (P6-152). A session takes its silence from the status reducer, so the register and
 *  the session state say the same word: a session that stopped and waits for a prompt stays quiet, not unknown. Pure. */
export function heartbeat(row: Pick<RegisterRow, "lastSignal" | "ended"> & Partial<Pick<RegisterRow, "kind" | "silence">>, now: Date): Heartbeat {
  if (row.ended) return "gone";
  if (row.silence !== undefined) return row.silence;
  if (row.lastSignal === undefined) return "unknown";
  const at = Date.parse(row.lastSignal);
  if (Number.isNaN(at)) return "unknown";
  const age = now.getTime() - at;
  if (age <= LIVE_MS) return "live"; // a time a little in the future (clock skew) is live too
  return age <= QUIET_MS || row.kind === "session" ? "quiet" : "unknown";
}

/** The queue of one register row: its ready, not archived tasks, oldest first. Derived, never stored. Pure. */
export function queueFor(tasks: readonly Task[], id: string): Task[] {
  return tasks
    .filter((t) => !t.archived && t.status === "ready" && t.assignee?.kind === "lead" && t.assignee.agent === id)
    .sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id));
}
