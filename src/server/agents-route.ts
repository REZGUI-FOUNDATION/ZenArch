// GET /api/agents (P3-002, P3-027): the agent register with each row's heartbeat, queue length and "may
// lead" mark. Built on every call from the journal of the situation report window, the task log and the
// marks; only the project folder's last name leaves the server, never a full path (as in the situation
// report). POST /api/agents/lead (P3-025) sets or clears a mark: human source, shared write checks, audited.
// GET /api/agents/limits (P3-068) gives the lead cap and the free slots; a POST changes the cap, audited.
import { foldAgents } from "../core/agents.ts";
import { AuditLog } from "../core/audit.ts";
import { readLeads, setLeadMark } from "../core/leads.ts";
import { leadSlots, MAX_LEADS_SETTING, setLeadCap } from "../core/limits.ts";
import { readRecords } from "../core/control.ts";
import { readDelegations } from "../core/delegations.ts";
import { hasProof, readReceipts } from "../core/receipts.ts";
import { readOperations } from "../core/operations.ts";
import { doneTimes, reliabilityOf, sentBackTasks } from "../core/reliability.ts";
import type { Reliability, ReliabilityInput, StepFact } from "../core/reliability.ts";
import type { CompanyAgents } from "../core/agents.ts";
import type { Receipt } from "../core/receipts.ts";
import { REVIEW_LOG } from "../core/review-step.ts";
import { buildRegister, heartbeat, queueFor } from "../core/register.ts";
import type { Heartbeat, RegisterRow } from "../core/register.ts";
import { sitrepWindow } from "../core/sitrep.ts";
import type { Protection } from "../core/protection.ts";
import { protectionView } from "./protection-view.ts";
import { foldStatus } from "../core/status.ts";
import { readTasks, TASK_LOG } from "../core/tasks.ts";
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
  /** The role the orchestrator gives a company agent. */
  role?: string;
  /** True when it holds no running task (a running delegation, or a ready task in its queue). */
  free: boolean;
  /** The facts of its finished tasks (P6-153), with counts. */
  reliability: Reliability;
}

/** The same facts for every agent that has the role. */
export interface RoleView { role: string; agents: number; reliability: Reliability }

/** The bot profiles; a damaged file shows no bots rather than breaking the register. */
function orNone<V>(read: () => V, none: V, doc: string, damaged: string[]): V {
  try {
    return read();
  } catch {
    damaged.push(doc);
    return none;
  }
}

/** The done steps of the plans the runner ran, with the proof of each step's work receipt. Pure. */
export function doneSteps(operations: ReturnType<typeof readOperations>["operations"], receipts: readonly Receipt[]): StepFact[] {
  return operations.filter((o) => o.planned === true).flatMap((o) => o.steps.filter((s) => s.state === "done").map((s): StepFact => {
    const r = s.receipt === undefined ? undefined : receipts.find((x) => x.id === s.receipt);
    return { ...(s.agent === undefined ? {} : { agent: s.agent }), ...(s.task === undefined ? {} : { task: s.task }), proof: r !== undefined && hasProof(r.proof) };
  }));
}

/** The done issues of each company agent, by register id, from the latest snapshot that counted them. Pure. */
export function orchestratorDone(companies: readonly CompanyAgents[]): Map<string, number> {
  return new Map(companies.flatMap((c) => c.agents.flatMap((a) => (typeof a.doneIssues === "number" && a.doneIssues > 0 ? [[`agent:${c.company}/${a.agent}`, a.doneIssues] as [string, number]] : []))));
}

/** The register. `damaged` names the documents that could not be read, so a missing bot or mark is not taken for none. */
export function registerView(home: string, now: Date = new Date(), settingsFile?: string): { agents: RegisterViewRow[]; roles: RoleView[]; damaged?: string[] } {
  const damaged: string[] = [];
  const { from, to } = sitrepWindow(now);
  const records = recordsSince(home, from, to);
  const levels = protectionView(home, records, from, settingsFile);
  const rows = buildRegister(foldStatus(records, to), foldAgents(records), orNone<BotProfile[]>(() => listBots(home), [], "bots", damaged), channelSignals(records));
  const tasks = readTasks(home).tasks;
  const leads = orNone(() => readLeads(home), {}, "leads", damaged);
  const companies = foldAgents(records);
  const roleOf = new Map<string, string>(companies.flatMap((c) => c.agents.flatMap((a) => (a.role === undefined || a.role === "" ? [] : [[`agent:${c.company}/${a.agent}`, a.role] as [string, string]]))));
  const delegations = orNone(() => readDelegations(home), [], "delegations", damaged);
  const receipts = orNone(() => readReceipts(home).receipts, [], "receipts", damaged);
  const input: ReliabilityInput = {
    tasks,
    delegations,
    receipts,
    steps: doneSteps(orNone(() => readOperations(home).operations, [], "operations", damaged), receipts),
    orchestratorDone: orchestratorDone(companies),
    sentBack: orNone(() => sentBackTasks(readRecords(home, REVIEW_LOG).records), [], "reviews", damaged),
    doneAt: orNone(() => doneTimes(readRecords(home, TASK_LOG).records), new Map(), "tasks", damaged),
  };
  const holding = new Set(delegations.filter((d) => d.ended === undefined).map((d) => d.lead));
  const agents = rows.map((r): RegisterViewRow => {
    const queue = queueFor(tasks, r.id).length;
    const role = roleOf.get(r.id);
    const beat = heartbeat(r, to);
    const level = r.kind === "session" ? levels.get(r.id.slice(8)) : undefined;
    // A row whose state is unknown or gone is never a free lead: ZenArch cannot tell what it is doing.
    return { ...r, heartbeat: beat, queue, mayLead: Object.hasOwn(leads, r.id), ...(level === undefined ? {} : { protection: level }), ...(role === undefined ? {} : { role }), free: queue === 0 && !holding.has(r.id) && (beat === "live" || beat === "quiet"), reliability: reliabilityOf([r.id], input) };
  });
  const roles = [...Map.groupBy(agents.filter((a) => a.role !== undefined), (a) => (a.role as string).toLowerCase())].map(([, g]) => ({ role: g[0]!.role as string, agents: g.length, reliability: reliabilityOf(g.map((a) => a.id), input) }));
  return { ...(damaged.length === 0 ? {} : { damaged }), agents, roles };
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
