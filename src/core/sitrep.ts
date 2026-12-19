// The situation report (concept section 7): who, status, what was done in the window with evidence,
// blocker, ask, and cost (the subscription quota). Pure: records and the quota object come in as
// arguments, no file access, no clock. Counts cover records inside [from, to] (both inclusive);
// the state comes from folding ALL records up to `to`. It never invents a number.

import { foldAgents } from "./agents.ts";
import type { CostCell } from "./cost.ts";
import type { PendingDecision } from "./decisions.ts";
import { classify, type Level } from "../sensors/risk.mjs";
import { classifyShell } from "../sensors/shell-risk.mjs";
import { activeAutoRuns } from "./autorun.ts";
import type { AutoRun } from "./autorun.ts";
import { directContacts } from "./contact.ts";
import type { DirectContact } from "./contact.ts";
import type { CompanyAgents } from "./agents.ts";
import { heartbeat } from "./register.ts";
import type { JournalRecord } from "./journal.ts";
import { needsYouItem, needsYouList } from "./needs-you.ts";
import type { HumanStepItem } from "./steps.ts";
import { type SecretWritten, secretLine, secretsWritten } from "./secrets-written.ts";
import { quotaWarning } from "./budgets.ts";
import type { NeedsYouItem } from "./needs-you.ts";
import { foldStatus } from "./status.ts";
import type { SessionRow, SessionState, Silence, StatusOptions } from "./status.ts";

export type QuotaCell =
  | { recorded: true; ts: string; fiveHourPct?: number; sevenDayPct?: number; fiveHourResetsAt?: string; sevenDayResetsAt?: string }
  | { recorded: false; why: string };

export interface SitrepSession {
  session: string;
  project?: string;
  /** The full working directory: present only in the report for the local UI (`paths`), never in the MCP tools, the CLI or a copied report. */
  path?: string;
  model?: string;
  state: SessionState;
  /** No signal and no end signal: `unknown`, or `probably-closed` after 3 hours (status.ts). The state is then "idle". */
  silence?: Silence;
  /** The time of the last signal; with `silence`, how long it has been silent. */
  lastSignal?: string;
  ended: boolean;
  prompts: number;
  toolCalls: number;
  toolFailures: number;
  /** Base names only, from the file path of Edit, Write and NotebookEdit calls that succeeded in the window; sorted, at most 10. */
  filesChanged: string[];
  blocker?: string;
  ask?: NeedsYouItem;
  /** Cost of the session (P5-019): Claude Code's own list-price estimate, or "not recorded" with the reason. */
  cost?: CostCell;
}

export interface Sitrep {
  from: string;
  to: string;
  sessions: SitrepSession[];
  needsYou: NeedsYouItem[];
  /** Agent companies (orchestrators): the latest snapshot of each, up to `to`. */
  agents: CompanyAgents[];
  /** Auto runs active at `to`: the assistant carries tasks on its own (P1-089). */
  autoRuns: AutoRun[];
  /** The latest direct contact of each agent inside the window (P1-077), for the red link of the map. */
  contacts: DirectContact[];
  quota: QuotaCell;
  /** Permission requests that wait for an answer in ZenArch (P2-070), oldest first; absent when there are none. */
  decisions?: SitrepDecision[];
  /** Files an agent wrote that hold a secret (P4-044), oldest first; absent when there are none. */
  secretsWritten?: SecretWritten[];
  /** Open human steps of tasks (P3-053), oldest first; only in the local UI's report, absent when there are none. */
  humanSteps?: HumanStepItem[];
  /** The 5-hour limit is over its budget (P4-042, warn at 80 % by default); absent otherwise. */
  quotaWarning?: string;
}

/** A pending permission request in the report: no tool input and no full path, only what and how long. */
export interface SitrepDecision {
  id: string;
  tool: string;
  session?: string;
  /** The last part of the session's folder. */
  project?: string;
  since: string;
  waitingMs: number;
  /** The risk level L0 to L4 from the classifier (P2-021, P2-072), always set by buildSitrep; never the reason, which can quote the input. */
  risk?: Level;
}

const MAX_FILES = 10;
const FILE_TOOLS = new Set(["Edit", "Write", "NotebookEdit"]);

function obj(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function pct(window: unknown): number | undefined {
  const v = obj(window)?.["used_percentage"];
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function resets(window: unknown): string | undefined {
  const v = obj(window)?.["resets_at"];
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const date = new Date(v * 1000);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/**
 * The quota cell from the parsed rate-limits.json ({ ts, rate_limits: { five_hour, seven_day } }). With `now`, a window whose
 * reset time has passed loses its percent and keeps its reset time: the figure is from before the reset and no newer reading
 * came, so it is never shown as current.
 */
export function quotaCell(input: unknown, now?: Date): QuotaCell {
  const file = obj(input);
  const limits = obj(file?.["rate_limits"]);
  const ts = file?.["ts"];
  if (!file || !limits || typeof ts !== "string") return { recorded: false, why: "no status line data yet" };
  const cell: { recorded: true; ts: string; fiveHourPct?: number; sevenDayPct?: number; fiveHourResetsAt?: string; sevenDayResetsAt?: string } = { recorded: true, ts };
  const five = pct(limits["five_hour"]);
  const seven = pct(limits["seven_day"]);
  const fiveReset = resets(limits["five_hour"]);
  const sevenReset = resets(limits["seven_day"]);
  if (five === undefined && seven === undefined) return { recorded: false, why: "no usage window in the status line data" };
  const live = (reset: string | undefined): boolean => now === undefined || reset === undefined || Date.parse(reset) > now.getTime();
  if (five !== undefined && live(fiveReset)) cell.fiveHourPct = five;
  if (seven !== undefined && live(sevenReset)) cell.sevenDayPct = seven;
  if (fiveReset !== undefined) cell.fiveHourResetsAt = fiveReset;
  if (sevenReset !== undefined) cell.sevenDayResetsAt = sevenReset;
  return cell;
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter((p) => p !== "");
  return parts.length > 0 ? parts[parts.length - 1]! : "";
}

function changedFile(data: Record<string, unknown>): string | undefined {
  const tool = data["tool_name"];
  if (typeof tool !== "string" || !FILE_TOOLS.has(tool)) return undefined;
  const input = obj(data["tool_input"]);
  // NotebookEdit names its file notebook_path in Claude Code; Edit and Write use file_path.
  const path = input?.["file_path"] ?? input?.["notebook_path"];
  if (typeof path !== "string") return undefined;
  const name = baseName(path);
  return name === "" ? undefined : name;
}

interface Window {
  prompts: number;
  toolCalls: number;
  toolFailures: number;
  files: Set<string>;
}

function blockerOf(row: SessionRow): string | undefined {
  if (row.ended || row.state !== "stuck") return undefined;
  if (row.stuckReason === "error") return row.error !== undefined ? `API error: ${row.error}` : "API error";
  return row.stuckReason === "failures" ? "repeated tool failures" : undefined;
}

/** Board answer to issue #47, question 4 (left to us, 13/12/2026): a report covers the time since the
 * previous report ended, or the last 24 hours when there is none (or it is older than 24 hours or in the future). */
export const SITREP_DEFAULT_SPAN_MS = 24 * 60 * 60_000;

export function sitrepWindow(now: Date, lastReportTo?: Date): { from: Date; to: Date } {
  const floor = now.getTime() - SITREP_DEFAULT_SPAN_MS;
  const last = lastReportTo?.getTime();
  const from = last !== undefined && Number.isFinite(last) && last >= floor && last <= now.getTime() ? last : floor;
  return { from: new Date(from), to: new Date(now.getTime()) };
}

export function buildSitrep(records: Iterable<JournalRecord>, input: { from: Date; to: Date; rateLimits?: unknown; options?: Partial<StatusOptions>; paths?: boolean; decisions?: readonly PendingDecision[]; home?: string; costOf?: (session: string) => CostCell }): Sitrep {
  const { from, to } = input;
  const fromMs = from.getTime();
  const toMs = to.getTime();
  const upToEnd: JournalRecord[] = [];
  const windows = new Map<string, Window>();
  for (const record of records) {
    const t = Date.parse(record.ts);
    if (!(t <= toMs)) continue;
    upToEnd.push(record);
    if (t < fromMs || record.source !== "claude-code" || !record.type.startsWith("hook.")) continue;
    const data = obj(record.data);
    const id = data?.["session_id"];
    if (!data || typeof id !== "string" || id === "") continue;
    let w = windows.get(id);
    if (!w) {
      w = { prompts: 0, toolCalls: 0, toolFailures: 0, files: new Set() };
      windows.set(id, w);
    }
    if (record.type === "hook.user-prompt-submit") w.prompts++;
    else if (record.type === "hook.post-tool-use") {
      w.toolCalls++;
      const file = changedFile(data);
      if (file !== undefined) w.files.add(file);
    } else if (record.type === "hook.post-tool-use-failure") {
      w.toolCalls++;
      w.toolFailures++;
    }
  }
  const rows = foldStatus(upToEnd, to, input.options);
  const sessions = rows.map((row): SitrepSession => {
    const w = windows.get(row.session);
    const s: SitrepSession = {
      session: row.session,
      state: row.state,
      ended: row.ended,
      prompts: w?.prompts ?? 0,
      toolCalls: w?.toolCalls ?? 0,
      toolFailures: w?.toolFailures ?? 0,
      filesChanged: w ? [...w.files].sort().slice(0, MAX_FILES) : [],
    };
    if (row.project !== undefined) s.project = row.project;
    if (input.paths === true && row.cwd !== undefined) s.path = row.cwd;
    if (row.model !== undefined) s.model = row.model;
    if (row.silence !== undefined) Object.assign(s, { silence: row.silence, lastSignal: row.lastTs });
    const blocker = blockerOf(row);
    if (blocker !== undefined) s.blocker = blocker;
    const ask = needsYouItem(row, to);
    if (ask) s.ask = ask;
    if (input.costOf !== undefined) s.cost = input.costOf(row.session);
    return s;
  });
  const report: Sitrep = { from: from.toISOString(), to: to.toISOString(), sessions, needsYou: needsYouList(rows, to), agents: foldAgents(upToEnd), autoRuns: activeAutoRuns(upToEnd, to), contacts: directContacts(upToEnd, from, to), quota: quotaCell(input.rateLimits, to) };
  const decisions = (input.decisions ?? []).map((d) => sitrepDecision(d, toMs, input.home));
  if (decisions.length > 0) report.decisions = decisions;
  const secrets = secretsWritten(upToEnd, from, to, input.paths === true);
  if (secrets.length > 0) report.secretsWritten = secrets;
  const warning = quotaWarning(report.quota.recorded ? report.quota.fiveHourPct : undefined);
  if (warning !== undefined) report.quotaWarning = warning;
  return report;
}

function sitrepDecision(d: PendingDecision, toMs: number, home: string | undefined): SitrepDecision {
  const request = { tool: d.tool_name, input: d.tool_input, ...(d.cwd !== undefined ? { cwd: d.cwd } : {}), ...(home !== undefined ? { home } : {}) };
  const risk = classify(request, { shell: classifyShell }).level;
  const out: SitrepDecision = { id: d.id, tool: d.tool_name, since: d.ts, waitingMs: Math.max(0, toMs - Date.parse(d.ts)), risk };
  if (d.session_id !== undefined) out.session = d.session_id;
  const project = d.cwd?.split(/[\\/]/).filter(Boolean).pop();
  if (project !== undefined) out.project = project;
  return out;
}

function minutes(ms: number): string {
  return `${Math.floor(ms / 60_000)} min`;
}

function askLine(item: NeedsYouItem): string {
  const where = item.project !== undefined ? ` (${item.project})` : "";
  const tool = item.tool !== undefined ? ` for ${item.tool}` : "";
  const message = item.message !== undefined ? `: ${item.message}` : "";
  return `- ${item.session}${where}: ${item.reason}${tool}, waiting ${minutes(item.waitingMs)} since ${item.since}${message}`;
}

/** The one word of a session's state; a silent one says so and since when, never "stuck". */
function stateWord(s: SitrepSession, to: string): string {
  if (s.silence === undefined || s.lastSignal === undefined) return s.state;
  const ms = Math.max(0, Date.parse(to) - Date.parse(s.lastSignal));
  const since = ms >= 3_600_000 ? `${Math.floor(ms / 3_600_000)} h` : minutes(ms);
  return `${s.silence === "unknown" ? "unknown" : "probably closed"} (no signal for ${since}, no end signal)`;
}

function sessionLine(s: SitrepSession, to: string): string {
  const who = [s.project, s.model].filter((x) => x !== undefined).join(", ");
  const head = `- ${s.session}${who !== "" ? ` (${who})` : ""}: ${stateWord(s, to)}`;
  const failed = s.toolFailures > 0 ? ` (${s.toolFailures} failed)` : "";
  const parts = [`${s.prompts} prompts`, `${s.toolCalls} tool calls${failed}`];
  if (s.filesChanged.length > 0) parts.push(`files: ${s.filesChanged.join(", ")}`);
  if (s.blocker !== undefined) parts.push(`blocker: ${s.blocker}`);
  if (s.cost?.recorded === true) parts.push(`cost about $${s.cost.value.toFixed(2)} (estimate at list price, not a bill)`);
  return `${head}, ${parts.join(", ")}`;
}

function companyAsks(c: CompanyAgents): string[] {
  const out: string[] = [];
  const name = c.companyName ?? c.company;
  if (c.pendingApprovals > 0) out.push(`- ${name}: ${c.pendingApprovals} ${c.pendingApprovals === 1 ? "approval waits" : "approvals wait"} for you`);
  for (const a of c.agents) if (a.needsYou && !a.ended) out.push(`- ${name} / ${a.name}: waits for your approval`);
  return out;
}

function companyLines(c: CompanyAgents, now: Date): string[] {
  const live = c.agents.filter((a) => !a.ended);
  // An agent whose last signal is past the quiet limit is unknown, never counted as working (P6-152). One that gave no
  // time at all keeps its reported state: the company snapshot itself is the signal.
  const unknown = live.filter((a) => a.lastHeartbeatAt !== undefined && heartbeat({ lastSignal: a.lastHeartbeatAt, ended: false }, now) === "unknown");
  const count = (state: string) => live.filter((a) => a.state === state && !unknown.includes(a)).length;
  const head = `- ${c.companyName ?? c.company} (${c.source}, seen ${c.seenAt}${c.unreachableSince !== undefined ? `, unreachable since ${c.unreachableSince}` : ""}): ${live.length} agents, ${count("working")} working, ${count("stuck")} stuck, ${count("idle")} idle${unknown.length > 0 ? `, ${unknown.length} unknown` : ""}`;
  const lines = [head];
  for (const a of live) {
    if (a.state === "idle" && !a.paused && a.liveRuns === 0) continue;
    const parts = [a.state === "stuck" && a.error !== undefined ? `stuck: ${a.error}` : a.state];
    if (a.paused) parts.push("paused");
    if (a.liveRuns > 0) parts.push(`${a.liveRuns} live runs`);
    if (a.openIssues > 0) parts.push(`${a.openIssues} open issues`);
    lines.push(`  - ${a.name}: ${parts.join(", ")}`);
  }
  return lines;
}

function quotaLine(q: QuotaCell): string {
  if (!q.recorded) return `Quota: not recorded (${q.why})`;
  const parts: string[] = [];
  const window = (name: string, pct: number | undefined, reset: string | undefined): void => {
    if (pct !== undefined) parts.push(`${name} ${pct}%${reset !== undefined ? ` (resets ${reset})` : ""}`);
    else if (reset !== undefined) parts.push(`${name} reset at ${reset}; no newer reading yet`);
  };
  window("5-hour", q.fiveHourPct, q.fiveHourResetsAt);
  window("7-day", q.sevenDayPct, q.sevenDayResetsAt);
  return `Quota: ${parts.join(", ")}, recorded ${q.ts}`;
}

export function sitrepMarkdown(s: Sitrep): string {
  const lines = [`# Situation report ${s.from} to ${s.to}`, "", "## Needs you", ""];
  const companyNeeds = s.agents.flatMap(companyAsks);
  if (s.needsYou.length === 0 && companyNeeds.length === 0 && s.secretsWritten === undefined && s.quotaWarning === undefined) lines.push("Nothing needs you.");
  if (s.quotaWarning !== undefined) lines.push(`- ${s.quotaWarning}`);
  for (const x of s.secretsWritten ?? []) lines.push(secretLine(x));
  for (const item of s.needsYou) lines.push(askLine(item));
  lines.push(...companyNeeds);
  if (s.decisions !== undefined) lines.push("", "## Pending decisions", "", ...s.decisions.map((d) => `- ${d.risk !== undefined ? `${d.risk} ` : ""}${d.tool}${d.project !== undefined ? ` in ${d.project}` : ""}${d.session !== undefined ? ` (${d.session})` : ""}: waiting ${Math.round(d.waitingMs / 1000)} s since ${d.since}`));
  lines.push("", "## Sessions", "");
  const live = s.sessions.filter((x) => !x.ended);
  const quiet = live.filter((x) => x.state === "idle" && x.prompts === 0 && x.toolCalls === 0 && x.filesChanged.length === 0 && x.ask === undefined && x.silence !== "unknown");
  const closed = quiet.filter((x) => x.silence === "probably-closed");
  const idle = quiet.length - closed.length;
  const shown = live.filter((x) => !quiet.includes(x));
  for (const x of shown) lines.push(sessionLine(x, s.to));
  if (idle > 0) lines.push(`- ${idle} idle ${idle === 1 ? "session" : "sessions"}`);
  if (closed.length > 0) lines.push(`- ${closed.length} probably closed ${closed.length === 1 ? "session" : "sessions"} (no signal for 3 h or more, no end signal)`);
  if (live.length === 0) lines.push("No sessions.");
  if (s.agents.length > 0) lines.push("", "## Agent companies", "", ...s.agents.flatMap((c) => companyLines(c, new Date(s.to))));
  if (s.autoRuns.length > 0) lines.push("", "## Auto runs", "", ...s.autoRuns.map((r) => `- ${r.by}${r.task !== undefined ? ` on ${r.task}` : ""}: since ${r.startedAt}, counts until ${r.until} without an end`));
  lines.push("", quotaLine(s.quota), "");
  return lines.join("\n");
}
