// The inbox (task P6-044, design docs/design/P6-041-inbox.md): one list of everything that reached the human,
// folded from what is already stored, with no second copy of any item. "To do" holds decisions and human
// steps, oldest first; they leave only by their own answer. Then unread messages, webhooks and captures,
// newest first; then read ones for 30 days. Read state is the control record log `inbox` (ops inbox.read and
// inbox.unread), human source only. Titles are short and never hold a body.
import { appendRecord, type ControlRecord, type Source } from "./control.ts";
import type { Capture } from "./captures.ts";
import type { PendingDecision } from "./decisions.ts";
import type { JournalRecord } from "./journal.ts";
import type { Level } from "./sensitivity.ts";
import type { HumanStepItem } from "./steps.ts";
import { AuditLog } from "./audit.ts";

export const INBOX_LOG = "inbox";
export const MAX_ITEMS = 500;
export const READ_KEEP_MS = 30 * 86_400_000;
export type InboxKind = "decision" | "step" | "message" | "webhook" | "capture";
export interface InboxItem { id: string; kind: InboxKind; channel: string; title: string; at: string; label: Level; todo: boolean; read: boolean }
export interface InboxSources { decisions: readonly PendingDecision[]; steps: readonly HumanStepItem[]; records: readonly JournalRecord[]; captures: readonly Capture[] }

const MARKABLE = /^(message|webhook|capture):[A-Za-z0-9-]{1,80}$/;
const LEVELS: readonly string[] = ["S0", "S1", "S2", "S3"];
const levelOf = (v: unknown, fallback: Level): Level => {
  const l = (typeof v === "object" && v !== null ? (v as { level?: unknown }).level : undefined) as string | undefined;
  return l !== undefined && LEVELS.includes(l) ? (l as Level) : fallback;
};
const str = (v: unknown, max: number): string | undefined => (typeof v === "string" && v !== "" ? v.slice(0, max) : undefined);

/** The ids the human marked read, from the read log: the last human op per id wins. Pure. */
export function readIds(records: readonly ControlRecord[]): Set<string> {
  const read = new Set<string>();
  for (const r of records) {
    if (r.source.kind !== "human" || !MARKABLE.test(r.id)) continue;
    if (r.op === "inbox.read") read.add(r.id);
    else if (r.op === "inbox.unread") read.delete(r.id);
  }
  return read;
}

function itemsOf(s: InboxSources, read: Set<string>): InboxItem[] {
  const out: InboxItem[] = [];
  for (const d of s.decisions) out.push({ id: `decision:${d.id}`, kind: "decision", channel: "decisions", title: `${d.tool_name.slice(0, 60)} waits for an answer`, at: d.ts, label: "S1", todo: true, read: false });
  for (const st of s.steps) out.push({ id: `step:${st.task}/${st.step}`, kind: "step", channel: "steps", title: `A step for you in ${st.title.slice(0, 80)}`, at: st.since, label: "S1", todo: true, read: false });
  for (const r of s.records) {
    const d = (typeof r.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
    if (r.type === "channel.message") {
      const id = `message:${r.id}`;
      out.push({ id, kind: "message", channel: `channel:${str(d["channel"], 40) ?? "unknown"}`, title: `A message from ${str(d["name"], 60) ?? "a paired chat"}`, at: r.ts, label: levelOf(d["label"], "S2"), todo: false, read: read.has(id) });
    } else if (r.type === "webhook.received") {
      const id = `webhook:${r.id}`;
      out.push({ id, kind: "webhook", channel: `hook:${str(d["hook"], 40) ?? "unknown"}`, title: `A webhook call from ${str(d["name"], 60) ?? "a webhook"}`, at: r.ts, label: levelOf(d["label"], "S2"), todo: false, read: read.has(id) });
    }
  }
  for (const c of s.captures) {
    const id = `capture:${c.id}`;
    const what = c.kind === "link" && c.url !== undefined && URL.canParse(c.url) ? `a link to ${new URL(c.url).host}` : `a ${c.kind}`;
    out.push({ id, kind: "capture", channel: `capture:${c.from}`, title: `You kept ${what}`, at: c.at, label: c.label.level, todo: false, read: c.project !== undefined || read.has(id) });
  }
  return out;
}

/** The inbox: to do oldest first, then unread newest first, then read newest first (30 days), at most 500. Pure. */
export function foldInbox(sources: InboxSources, readLog: readonly ControlRecord[], now: Date): { items: InboxItem[]; more: number } {
  const all = itemsOf(sources, readIds(readLog));
  const newest = (a: InboxItem, b: InboxItem) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id);
  const todo = all.filter((i) => i.todo).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const unread = all.filter((i) => !i.todo && !i.read).sort(newest);
  const read = all.filter((i) => !i.todo && i.read && now.getTime() - Date.parse(i.at) <= READ_KEEP_MS).sort(newest);
  const list = [...todo, ...unread, ...read];
  return { items: list.slice(0, MAX_ITEMS), more: Math.max(0, list.length - MAX_ITEMS) };
}

/** Mark one message, webhook or capture read or unread, for the human only. Decisions and steps leave by their answer. */
export function markInbox(home: string, source: Source, id: string, read: boolean, now: Date = new Date()): ControlRecord {
  const why = source.kind !== "human" ? "only the human marks the inbox" : !MARKABLE.test(id) ? "a decision or step leaves the inbox by its answer" : undefined;
  if (why !== undefined) {
    new AuditLog(home).append({ actor: source.kind, action: "inbox.refused", target: id.slice(0, 200), detail: { reason: why } }, { at: now });
    throw new Error(why);
  }
  return appendRecord(home, INBOX_LOG, { source, op: read ? "inbox.read" : "inbox.unread", id }, now);
}
