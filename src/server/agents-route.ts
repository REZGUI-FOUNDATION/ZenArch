// GET /api/agents (P3-002, P3-027): the agent register with each row's heartbeat and queue length. Read only.
// Built on every call from the journal of the situation report window and the task log; nothing is stored.
// Only the project folder's last name leaves the server, never a full path (as in the situation report).
import { foldAgents } from "../core/agents.ts";
import { buildRegister, heartbeat, queueFor } from "../core/register.ts";
import type { Heartbeat, RegisterRow } from "../core/register.ts";
import { sitrepWindow } from "../core/sitrep.ts";
import { foldStatus } from "../core/status.ts";
import { readTasks } from "../core/tasks.ts";
import type { Route } from "./http.ts";
import { recordsSince } from "./source.ts";
import { reply } from "./write.ts";

export interface RegisterViewRow extends RegisterRow {
  heartbeat: Heartbeat;
  /** The number of ready tasks waiting for this agent. */
  queue: number;
}

export function registerView(home: string, now: Date = new Date()): { agents: RegisterViewRow[] } {
  const { from, to } = sitrepWindow(now);
  const records = recordsSince(home, from, to);
  const rows = buildRegister(foldStatus(records, to), foldAgents(records));
  const tasks = readTasks(home).tasks;
  return { agents: rows.map((r) => ({ ...r, heartbeat: heartbeat(r, to), queue: queueFor(tasks, r.id).length })) };
}

export function agentsRoute(home: string): Route {
  // A POST here never arrives: the server answers 405 to every path that is not a write route.
  return (_req, res, url) => {
    if (url.pathname !== "/api/agents") return false;
    return reply(res, 200, registerView(home));
  };
}
