// Paperclip responses to ZenArch agent rows. Pure. Allow-list first: the agent rows of the API carry
// adapter configuration (paths, model, flags), so only the named fields below are ever kept.
// Status words from Paperclip 2026.1207.0, @paperclipai/shared/dist/constants.js (AGENT_STATUSES,
// ISSUE_STATUSES, HEARTBEAT_RUN_STATUSES, APPROVAL_STATUSES), read 13/12/2026. See issue #56.

import type { AgentRow, AgentSnapshot } from "../../core/agents.ts";
import { redact } from "../../sensors/secrets.mjs";

export interface PaperclipAgent { id: string; name: string; role?: string; title?: string; status: string; lifecycleState?: string; reportsTo?: string; lastHeartbeatAt?: string; errorReason?: string }
export interface PaperclipIssue { id: string; status: string; assigneeAgentId?: string }
export interface PaperclipRun { id: string; status: string; agentId?: string }
export interface PaperclipApproval { id: string; status: string }

const ERROR_MAX = 100;
const CLOSED_ISSUES = new Set(["done", "cancelled"]);
const LIVE_RUNS = new Set(["queued", "running"]);

type Raw = Record<string, unknown>;

function obj(value: unknown): Raw | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Raw) : undefined;
}

/** A kept string, with any secret in it masked: names, roles, titles and error text are free text a person or a tool wrote. */
function str(raw: Raw, key: string): string | undefined {
  const v = raw[key];
  return typeof v === "string" && v !== "" ? redact(v).text : undefined;
}

/** Copy only the named string fields; drop the object when a required one is missing. */
function pick<T>(value: unknown, required: string[], optional: string[]): T | undefined {
  const raw = obj(value);
  if (!raw) return undefined;
  const out: Raw = {};
  for (const key of required) {
    const v = str(raw, key);
    if (v === undefined) return undefined;
    out[key] = v;
  }
  for (const key of optional) {
    const v = str(raw, key);
    if (v !== undefined) out[key] = v;
  }
  return out as T;
}

function pickAll<T>(list: unknown, required: string[], optional: string[]): T[] {
  if (!Array.isArray(list)) return [];
  return list.map((item) => pick<T>(item, required, optional)).filter((item): item is T => item !== undefined);
}

export const pickAgents = (list: unknown): PaperclipAgent[] =>
  pickAll(list, ["id", "name", "status"], ["role", "title", "lifecycleState", "reportsTo", "lastHeartbeatAt", "errorReason"]);
export const pickIssues = (list: unknown): PaperclipIssue[] => pickAll(list, ["id", "status"], ["assigneeAgentId"]);
export const pickRuns = (list: unknown): PaperclipRun[] => pickAll(list, ["id", "status"], ["agentId"]);
export const pickApprovals = (list: unknown): PaperclipApproval[] => pickAll(list, ["id", "status"], []);

/** One agent row; the mapping of each status word is listed in issue #56. */
export function agentRow(agent: PaperclipAgent, openIssues: number, liveRuns: number): AgentRow {
  const row: AgentRow = { agent: agent.id, name: agent.name, state: "idle", paused: false, ended: false, nativeStatus: agent.status, openIssues, liveRuns };
  if (agent.role !== undefined) row.role = agent.role;
  if (agent.title !== undefined) row.title = agent.title;
  if (agent.reportsTo !== undefined) row.reportsTo = agent.reportsTo;
  if (agent.lifecycleState !== undefined) row.lifecycle = agent.lifecycleState;
  if (agent.lastHeartbeatAt !== undefined) row.lastHeartbeatAt = agent.lastHeartbeatAt;
  switch (agent.status) {
    case "running":
      row.state = "working";
      break;
    case "error":
      row.state = "stuck";
      row.stuckReason = "error";
      if (agent.errorReason !== undefined) row.error = agent.errorReason.slice(0, ERROR_MAX);
      break;
    case "paused":
      row.paused = true;
      break;
    case "pending_approval":
      row.needsYou = { reason: "approval" };
      break;
    case "terminated":
      row.ended = true;
      break;
    default:
      // idle, active and any word this version does not know: idle, with the native word kept.
      break;
  }
  return row;
}

/** The snapshot of one company from the four raw API answers. */
export function toSnapshot(company: { id: string; name?: string }, agents: unknown, issues: unknown, runs: unknown, approvals: unknown, done?: unknown): AgentSnapshot {
  const openIssues = new Map<string, number>();
  for (const issue of pickIssues(issues)) {
    if (issue.assigneeAgentId === undefined || CLOSED_ISSUES.has(issue.status)) continue;
    openIssues.set(issue.assigneeAgentId, (openIssues.get(issue.assigneeAgentId) ?? 0) + 1);
  }
  const liveRuns = new Map<string, number>();
  for (const run of pickRuns(runs)) {
    if (run.agentId === undefined || !LIVE_RUNS.has(run.status)) continue;
    liveRuns.set(run.agentId, (liveRuns.get(run.agentId) ?? 0) + 1);
  }
  // Done issues (the track record): counted only when they were read, so an old record never reads as "none done".
  const doneIssues = new Map<string, number>();
  for (const issue of done === undefined ? [] : pickIssues(done)) {
    if (issue.assigneeAgentId === undefined || issue.status !== "done") continue;
    doneIssues.set(issue.assigneeAgentId, (doneIssues.get(issue.assigneeAgentId) ?? 0) + 1);
  }
  const snapshot: AgentSnapshot = {
    company: company.id,
    agents: pickAgents(agents).map((a) => ({ ...agentRow(a, openIssues.get(a.id) ?? 0, liveRuns.get(a.id) ?? 0), ...(done === undefined ? {} : { doneIssues: doneIssues.get(a.id) ?? 0 }) })),
    pendingApprovals: pickApprovals(approvals).filter((a) => a.status === "pending").length,
  };
  if (company.name !== undefined) snapshot.companyName = redact(company.name).text;
  return snapshot;
}
