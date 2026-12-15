// GET /api/agents (P3-002, P3-027): the agent register with each row's heartbeat, queue length and "may
// lead" mark. Built on every call from the journal of the situation report window, the task log and the
// marks; only the project folder's last name leaves the server, never a full path (as in the situation
// report). POST /api/agents/lead (P3-025) sets or clears a mark: human source, shared write checks, audited.
import { foldAgents } from "../core/agents.ts";
import { AuditLog } from "../core/audit.ts";
import { readLeads, setLeadMark } from "../core/leads.ts";
import { buildRegister, heartbeat, queueFor } from "../core/register.ts";
import type { Heartbeat, RegisterRow } from "../core/register.ts";
import { sitrepWindow } from "../core/sitrep.ts";
import { foldStatus } from "../core/status.ts";
import { readTasks } from "../core/tasks.ts";
import type { Route } from "./http.ts";
import { recordsSince } from "./source.ts";
import { readJsonWrite, reply } from "./write.ts";

export interface RegisterViewRow extends RegisterRow {
  heartbeat: Heartbeat;
  /** The number of ready tasks waiting for this agent. */
  queue: number;
  /** True once the human marked it "may lead"; no agent may lead before (board answer Q4). */
  mayLead: boolean;
}

export function registerView(home: string, now: Date = new Date()): { agents: RegisterViewRow[] } {
  const { from, to } = sitrepWindow(now);
  const records = recordsSince(home, from, to);
  const rows = buildRegister(foldStatus(records, to), foldAgents(records));
  const tasks = readTasks(home).tasks;
  const leads = readLeads(home);
  return { agents: rows.map((r) => ({ ...r, heartbeat: heartbeat(r, to), queue: queueFor(tasks, r.id).length, mayLead: Object.hasOwn(leads, r.id) })) };
}

export function agentsRoute(home: string): Route {
  let audit: AuditLog | undefined;
  // A POST to /api/agents never arrives: the server answers 405 to every path that is not a write route.
  return async (req, res, url) => {
    if (url.pathname === "/api/agents") return reply(res, 200, registerView(home));
    if (url.pathname !== "/api/agents/lead") return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    try {
      const changed = setLeadMark(home, { kind: "human" }, b["id"], b["may"]);
      if (changed) {
        audit ??= new AuditLog(home);
        audit.append({ actor: "board", action: b["may"] === true ? "agent.lead.mark" : "agent.lead.unmark", target: b["id"] as string, detail: {} });
      }
      return reply(res, 200, { id: b["id"], mayLead: b["may"] === true, changed });
    } catch (e) {
      return reply(res, 400, { error: e instanceof Error ? e.message : "the change failed" });
    }
  };
}
