// GET /api/activity (part 1.9, #88): the newest journal events as a short, allow-listed feed for the
// Activity panel. Read only. Only fixed fields are copied; prompts, commands, messages and tool
// input or output never leave the journal.
import { Journal } from "../core/journal.ts";
import type { JournalRecord } from "../core/journal.ts";
import { nextStartFolder } from "../core/session-folder.ts";
import type { StartFolder } from "../core/session-folder.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";

export interface ActivityItem {
  ts: string;
  kind: string;
  /** First 8 characters of the session id. */
  session?: string;
  /** Last folder name of the working directory. */
  project?: string;
  tool?: string;
  /** File name (no folders) as the status report records it; only for "file-change". */
  file?: string;
}

/** Journal type (source "claude-code") to kind. Anything not listed is skipped, e.g. pre-tool-use
 * (it duplicates post-tool-use), subagent events, notification and unknown types. */
const KINDS: Record<string, string> = {
  "hook.session-start": "session-start",
  "hook.user-prompt-submit": "prompt",
  "hook.post-tool-use": "tool",
  "hook.post-tool-use-failure": "tool-failed",
  "hook.permission-request": "ask",
  "hook.stop": "stop",
  "hook.stop-failure": "stop-failed",
  "hook.session-end": "session-end",
};
const FILE_TOOLS = new Set(["Edit", "Write", "NotebookEdit"]);
const TOOL_NAME = /^[\w.:-]{1,64}$/;

function obj(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function lastPart(path: unknown): string | undefined {
  if (typeof path !== "string") return undefined;
  const name = path.split(/[\\/]/).filter((p) => p !== "").pop();
  return name === undefined || name.length > 200 ? undefined : name;
}

/** The start folder of each session in the records, oldest first (session-folder.ts). Pure. */
function startFolders(records: readonly JournalRecord[], into: Map<string, StartFolder>): void {
  for (const r of records) {
    const data = r.source === "claude-code" ? obj(r.data) : undefined;
    const id = data?.["session_id"];
    if (typeof id !== "string" || id === "") continue;
    const next = nextStartFolder(into.get(id), data!["cwd"], data!["transcript_path"]);
    if (next !== undefined) into.set(id, next);
  }
}

function toItem(record: JournalRecord, folders: ReadonlyMap<string, StartFolder>): ActivityItem | undefined {
  const base = KINDS[record.type];
  const data = obj(record.data);
  if (base === undefined || record.source !== "claude-code" || data === undefined) return undefined;
  const item: ActivityItem = { ts: record.ts, kind: base };
  if (typeof data["session_id"] === "string" && data["session_id"] !== "") item.session = data["session_id"].slice(0, 8);
  // The folder the session started in, so one session never shows under two projects (audit 18/12/2026, item 5).
  const start = typeof data["session_id"] === "string" ? folders.get(data["session_id"]) : undefined;
  const project = lastPart(start?.cwd ?? data["cwd"]);
  if (project !== undefined) item.project = project;
  const tool = data["tool_name"];
  if (typeof tool === "string" && TOOL_NAME.test(tool) && base !== "prompt") item.tool = tool;
  if (base === "tool" && typeof tool === "string" && FILE_TOOLS.has(tool)) {
    const input = obj(data["tool_input"]);
    const file = lastPart(input?.["file_path"] ?? input?.["notebook_path"]);
    if (file !== undefined) {
      item.kind = "file-change";
      item.file = file;
    }
  }
  return item;
}

export function activityView(home: string, limit = 30): { items: ActivityItem[] } {
  const journal = new Journal(home);
  const items: ActivityItem[] = [];
  // Newest day file first; stop as soon as `limit` items are found. The start folders come from the days read,
  // oldest first, so the items get their project at the end.
  const read: { record: JournalRecord }[] = [];
  const days: JournalRecord[][] = [];
  for (const day of journal.days().reverse()) {
    const records = journal.read(day).records;
    days.unshift(records);
    for (let i = records.length - 1; i >= 0 && read.length < limit; i--) {
      if (toItem(records[i]!, new Map()) !== undefined) read.push({ record: records[i]! });
    }
    if (read.length >= limit) break;
  }
  const folders = new Map<string, StartFolder>();
  for (const records of days) startFolders(records, folders);
  for (const { record } of read) items.push(toItem(record, folders)!);
  return { items };
}

export function activityRoute(home: string): Route {
  return (_req, res, url) => {
    if (url.pathname !== "/api/activity") return false;
    send(res, 200, "application/json; charset=utf-8", JSON.stringify(activityView(home)));
    return true;
  };
}
