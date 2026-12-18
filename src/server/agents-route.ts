// GET /api/agents (P3-002, P3-027): the agent register with each row's heartbeat, queue length and "may
// lead" mark. Built on every call from the journal of the situation report window, the task log and the
// marks; only the project folder's last name leaves the server, never a full path (as in the situation
// report). POST /api/agents/lead (P3-025) sets or clears a mark: human source, shared write checks, audited.
// GET /api/agents/limits (P3-068) gives the lead cap and the free slots; a POST changes the cap, audited.
import { foldAgents } from "../core/agents.ts";
import { AuditLog } from "../core/audit.ts";
import { readLeads, setLeadMark } from "../core/leads.ts";
import { leadSlots, MAX_LEADS_SETTING, setLeadCap } from "../core/limits.ts";
import { buildRegister, heartbeat, queueFor } from "../core/register.ts";
import type { Heartbeat, RegisterRow } from "../core/register.ts";
import { sitrepWindow } from "../core/sitrep.ts";
import type { Protection } from "../core/protection.ts";
import { protectionView } from "./protection-view.ts";
import { foldStatus } from "../core/status.ts";
import { readTasks } from "../core/tasks.ts";
import type { BotProfile } from "../core/bot-profile.ts";
import { channelSignals, listBots } from "../core/bots.ts";
import type { Route } from "./http.ts";
import { recordsSince } from "./source.ts";
import { readJsonWrite, reply } from "./write.ts";

export interface RegisterViewRow extends RegisterRow {
  heartbeat: Heartbeat;
  /** The number of ready tasks waiting for this agent. */
  queue: number;
  /** True once the human marked it "may lead"; no agent may lead before (board answer Q4). */
  mayLead: boolean;
  /** A session's protection level (P6-151), from the hooks seen in its journal; absent for other rows. */
  protection?: Protection;
}

/** The bot profiles; a damaged file shows no bots rather than breaking the register. */
function orNone<V>(read: () => V, none: V, doc: string, damaged: string[]): V {
  try {
    return read();
  } catch {
    damaged.push(doc);
    return none;
  }
}

/** The register. `damaged` names the documents that could not be read, so a missing bot or mark is not taken for none. */
export function registerView(home: string, now: Date = new Date(), settingsFile?: string): { agents: RegisterViewRow[]; damaged?: string[] } {
  const damaged: string[] = [];
  const { from, to } = sitrepWindow(now);
  const records = recordsSince(home, from, to);
  const levels = protectionView(home, records, from, settingsFile);
  const rows = buildRegister(foldStatus(records, to), foldAgents(records), orNone<BotProfile[]>(() => listBots(home), [], "bots", damaged), channelSignals(records));
  const tasks = readTasks(home).tasks;
  const leads = orNone(() => readLeads(home), {}, "leads", damaged);
  return { ...(damaged.length === 0 ? {} : { damaged }), agents: rows.map((r) => ({ ...r, heartbeat: heartbeat(r, to), queue: queueFor(tasks, r.id).length, mayLead: Object.hasOwn(leads, r.id), ...(r.kind === "session" && levels.has(r.id.slice(8)) ? { protection: levels.get(r.id.slice(8))! } : {}) })) };
}

export function agentsRoute(home: string, settingsFile?: string): Route {
  let audit: AuditLog | undefined;
  // A POST to /api/agents never arrives: the server answers 405 to every path that is not a write route.
  const limitsView = () => ({ ...leadSlots(home), max: MAX_LEADS_SETTING });
  const limits = async (req: Parameters<Route>[0], res: Parameters<Route>[1]): Promise<boolean> => {
    if (req.method === "GET") return reply(res, 200, limitsView());
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const leads = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["leads"] : undefined;
    try {
      const { from, to } = setLeadCap(home, { kind: "human" }, leads);
      if (from !== to) {
        audit ??= new AuditLog(home);
        audit.append({ actor: "board", action: "limits.change", target: "leads", detail: { from, to } });
      }
      return reply(res, 200, limitsView());
    } catch (e) {
      return reply(res, 400, { error: e instanceof Error ? e.message : "the change failed" });
    }
  };
  return async (req, res, url) => {
    if (url.pathname === "/api/agents") return reply(res, 200, registerView(home, new Date(), settingsFile));
    if (url.pathname === "/api/agents/limits") return limits(req, res);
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
