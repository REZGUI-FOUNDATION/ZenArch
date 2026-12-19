// Session status: a pure reducer from journal records to one row per agent session.
// It reads hook records only (type "hook.<event>", source "claude-code"), never the screen
// (AGENTS.md rule 13). No file access and no clock: the caller passes `now`. It never mutates
// its input. The three states (working, idle, stuck) come from UI decision R-40, question 8,
// answered by the board on 11/12/2026; "needs you" is a separate flag, not a state.
// Hook events are documented at https://code.claude.com/docs/en/hooks (read 13/12/2026).

import type { JournalRecord } from "./journal.ts";
import { folderName, nextStartFolder } from "./session-folder.ts";
import type { StartFolder } from "./session-folder.ts";

export type SessionState = "working" | "idle" | "stuck";

export interface StatusOptions {
  /** A working session with no event for longer than this many milliseconds becomes stuck. */
  staleMs: number;
  /** Whether an idle_prompt notification counts as "needs you" (otherwise the row is just idle). */
  idlePromptNeedsYou: boolean;
  /** This many tool failures in a row (no success, prompt or stop between them) make a session stuck. */
  failureStreak: number;
}

// The board answered issue #47 on 13/12/2026: 10 minutes of silence make a working session stuck;
// an idle_prompt notification means "needs you"; repeated tool failures make a session stuck.
// The board left the streak length to us: 3 failures in a row.
export const DEFAULT_STATUS_OPTIONS: StatusOptions = { staleMs: 10 * 60_000, idlePromptNeedsYou: true, failureStreak: 3 };

export interface NeedsYou {
  since: string;
  reason: "permission" | "elicitation" | "input" | "idle-prompt";
  tool?: string;
  message?: string;
}

export interface SessionRow {
  session: string;
  /** Last path segment of the folder the session started in (session-folder.ts), never of a later `cd`. */
  project?: string;
  /** The full folder the session started in (board 15/12/2026, P1-092): only for the local UI on 127.0.0.1, never sent anywhere
   * else; the situation report leaves it out unless asked (`buildSitrep` with `paths`). */
  cwd?: string;
  model?: string;
  state: SessionState;
  stuckReason?: "error" | "silent" | "failures";
  error?: string;
  needsYou?: NeedsYou;
  ended: boolean;
  firstTs: string;
  lastTs: string;
  lastEvent: string;
  prompts: number;
  toolCalls: number;
  toolFailures: number;
}

const MESSAGE_MAX = 200;
const ERROR_MAX = 100;

type NeedsReason = NeedsYou["reason"];

/** The hook stdin fields this reducer reads (all unchecked until used). */
interface HookData {
  session_id?: unknown;
  hook_event_name?: unknown;
  cwd?: unknown;
  transcript_path?: unknown;
  model?: unknown;
  tool_name?: unknown;
  notification_type?: unknown;
  message?: unknown;
  error?: unknown;
  display_name?: unknown;
  id?: unknown;
}

function asObject(value: unknown): HookData | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as HookData) : undefined;
}

function cut(value: unknown, max: number): string | undefined {
  return typeof value === "string" ? value.slice(0, max) : undefined;
}

function modelOf(model: unknown): string | undefined {
  if (typeof model === "string") return model;
  const obj = asObject(model);
  if (!obj) return undefined;
  if (typeof obj.display_name === "string") return obj.display_name;
  if (typeof obj.id === "string") return obj.id;
  return undefined;
}

function setWorking(row: SessionRow): void {
  row.state = "working";
  delete row.stuckReason;
  delete row.error;
}

function setIdle(row: SessionRow): void {
  row.state = "idle";
  delete row.stuckReason;
  delete row.error;
}

function setNeeds(row: SessionRow, ts: string, reason: NeedsReason, tool?: string, message?: string): void {
  const since = row.needsYou && row.needsYou.reason === reason ? row.needsYou.since : ts;
  const needs: NeedsYou = { since, reason };
  if (tool !== undefined) needs.tool = tool;
  if (message !== undefined) needs.message = message;
  row.needsYou = needs;
}

function notificationReason(kind: unknown, options: StatusOptions): NeedsReason | undefined {
  if (kind === "permission_prompt") return "permission";
  if (kind === "elicitation_dialog" || kind === "elicitation_url_dialog") return "elicitation";
  if (kind === "agent_needs_input") return "input";
  if (kind === "idle_prompt" && options.idlePromptNeedsYou) return "idle-prompt";
  return undefined;
}

/** Working, unless a failure streak holds the session stuck: only a success, a prompt or a stop ends it. */
function work(row: SessionRow): void {
  if (row.stuckReason !== "failures") setWorking(row);
}

function applyRecord(row: SessionRow, event: string, ts: string, data: HookData, options: StatusOptions, streaks: Map<string, number>): void {
  if (event === "post-tool-use-failure") {
    const streak = (streaks.get(row.session) ?? 0) + 1;
    streaks.set(row.session, streak);
    row.toolCalls++;
    row.toolFailures++;
    delete row.needsYou;
    if (streak >= options.failureStreak) {
      row.state = "stuck";
      row.stuckReason = "failures";
      delete row.error;
    } else work(row);
    return;
  }
  if (event === "post-tool-use" || event === "user-prompt-submit" || event === "stop" || event === "session-start") {
    streaks.delete(row.session);
  }
  switch (event) {
    case "session-start":
      setIdle(row);
      delete row.needsYou;
      row.ended = false;
      break;
    case "user-prompt-submit":
      setWorking(row);
      row.prompts++;
      delete row.needsYou;
      break;
    case "pre-tool-use":
      work(row);
      break;
    case "post-tool-use":
      setWorking(row);
      row.toolCalls++;
      delete row.needsYou;
      break;
    case "subagent-start":
    case "pre-compact":
      work(row);
      break;
    case "permission-request":
      setNeeds(row, ts, "permission", cut(data.tool_name, MESSAGE_MAX));
      break;
    case "notification": {
      const reason = notificationReason(data.notification_type, options);
      if (reason) setNeeds(row, ts, reason, undefined, cut(data.message, MESSAGE_MAX));
      break;
    }
    case "stop":
      setIdle(row);
      delete row.needsYou;
      break;
    case "stop-failure": {
      row.state = "stuck";
      row.stuckReason = "error";
      const error = cut(data.error, ERROR_MAX);
      if (error !== undefined) row.error = error;
      else delete row.error;
      delete row.needsYou;
      break;
    }
    case "session-end":
      setIdle(row);
      row.ended = true;
      delete row.needsYou;
      break;
    default:
      // subagent-stop (a background subagent can end after the main turn's Stop, so it must not
      // make an idle session working again), permission-denied and unknown hook types:
      // only lastTs and lastEvent change.
      break;
  }
}

const STATE_RANK: Record<SessionState, number> = { stuck: 0, working: 1, idle: 2 };

function rank(row: SessionRow): number {
  if (row.ended) return 4;
  if (row.needsYou) return 0;
  return 1 + STATE_RANK[row.state];
}

function compareRows(a: SessionRow, b: SessionRow): number {
  const byRank = rank(a) - rank(b);
  if (byRank !== 0) return byRank;
  if (rank(a) === 0 && a.needsYou && b.needsYou && a.needsYou.since !== b.needsYou.since) {
    return a.needsYou.since < b.needsYou.since ? -1 : 1;
  }
  return a.lastTs < b.lastTs ? 1 : a.lastTs > b.lastTs ? -1 : 0;
}

/** Fold journal records, in order, into one row per session. Sorted for display; see compareRows. */
export function foldStatus(records: Iterable<JournalRecord>, now: Date, options: Partial<StatusOptions> = {}): SessionRow[] {
  const opts: StatusOptions = { ...DEFAULT_STATUS_OPTIONS, ...options };
  const rows = new Map<string, SessionRow>();
  const streaks = new Map<string, number>();
  const folders = new Map<string, StartFolder>();
  for (const record of records) {
    if (record.source !== "claude-code" || !record.type.startsWith("hook.")) continue;
    const data = asObject(record.data);
    if (!data || typeof data.session_id !== "string" || data.session_id === "") continue;
    let row = rows.get(data.session_id);
    if (!row) {
      row = {
        session: data.session_id,
        state: "idle",
        ended: false,
        firstTs: record.ts,
        lastTs: record.ts,
        lastEvent: record.type,
        prompts: 0,
        toolCalls: 0,
        toolFailures: 0,
      };
      rows.set(row.session, row);
    }
    row.lastTs = record.ts;
    row.lastEvent = typeof data.hook_event_name === "string" ? data.hook_event_name : record.type;
    const folder = nextStartFolder(folders.get(row.session), data.cwd, data.transcript_path);
    if (folder !== undefined && folder !== folders.get(row.session)) {
      folders.set(row.session, folder);
      const project = folderName(folder.cwd);
      if (project !== undefined) row.project = project;
      else delete row.project;
      row.cwd = folder.cwd;
    }
    const model = modelOf(data.model);
    if (model !== undefined) row.model = model;
    applyRecord(row, record.type.slice("hook.".length), record.ts, data, opts, streaks);
  }
  const limit = now.getTime() - opts.staleMs;
  for (const row of rows.values()) {
    // A session waiting for the human is not silent: it waits on us, so the stale limit does not apply.
    if (row.state === "working" && !row.ended && !row.needsYou && Date.parse(row.lastTs) < limit) {
      row.state = "stuck";
      row.stuckReason = "silent";
    }
  }
  return [...rows.values()].sort(compareRows);
}
