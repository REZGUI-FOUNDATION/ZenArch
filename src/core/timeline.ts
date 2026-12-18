// The replay timeline (P6-156, docs/design/P6-150-honest-status.md part 7): what happened in one session or one
// task, in time order, from what ZenArch already recorded: the journal (prompts and tool uses, as the hook
// redacted them), the audit log (decisions, policy answers, task changes), the receipts and the open problems.
// View only: nothing here runs, sends or writes anything. Pure: the reader (timeline-read.ts) gathers the inputs.
// Every text is redacted again and cut, so a secret that slipped into a record never reaches the screen.
// A plan card (P7-090) will ask the same question with an operation id: it adds a case to `Subject` and to the
// scope the reader builds, and this function stays as it is.
import { redact } from "../sensors/secrets.mjs";
import type { AuditEntry } from "./audit.ts";
import type { JournalRecord } from "./journal.ts";
import type { Delegation } from "./delegations.ts";
import type { OpenProblem } from "./problem-log.ts";
import type { Receipt } from "./receipts.ts";
import type { Task } from "./tasks.ts";
import { shownPath } from "./proof.ts";

export const KINDS = ["request", "tool", "decision", "policy", "file", "problem", "receipt", "note"] as const;
export type TimelineKind = (typeof KINDS)[number];

/** What a timeline is about. P7-090 adds `{ operation: string }` here. */
export type Subject = { session: string } | { task: string };

export interface TimelineEntry {
  at: string;
  kind: TimelineKind;
  /** `you`, `zenarch`, `agent`, or the actor of an audit line (cut, redacted). */
  who: string;
  /** English words and data (a tool name, a file, a command, a title); the page words the label itself. */
  text: string;
  /** Arabic words, only where the text is a sentence of ZenArch (a problem). */
  textAr?: string;
  /** What happened, as a fixed code the page turns into a label. */
  what: string;
  /** False when the step failed or was refused. */
  ok?: boolean;
  /** Where it came from: `journal:<id>`, `audit:<seq>`, `receipt:<id>`, `problem:<code>`, `task:<id>`. */
  ref: string;
}

export interface Scope {
  /** The sessions in the question, each with the time window to read. */
  sessions: { id: string; from: string; to: string; project?: string }[];
  /** The tasks in the question. */
  tasks: Task[];
  delegations: Delegation[];
  from: string;
  to: string;
}

export interface TimelineInput {
  scope: Scope;
  records: readonly JournalRecord[];
  audit: readonly AuditEntry[];
  receipts: readonly Receipt[];
  problems: readonly OpenProblem[];
}

export interface Timeline {
  entries: TimelineEntry[];
  /** How many entries there were before the cap; the newest `entries.length` are shown. */
  total: number;
  capped: boolean;
  from: string;
  to: string;
}

export const MAX_ENTRIES = 500;
const FILE_TOOLS = new Set(["Edit", "Write", "NotebookEdit"]);
const TOOL_NAME = /^[\w.:-]{1,64}$/;

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** One line of safe words: redacted, spaces folded, cut. Pure. */
export function say(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const one = redact(v.slice(0, max * 4)).text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

const who = (actor: string): string => (actor === "board" || actor === "human" ? "you" : say(actor, 40) || "zenarch");

function fromJournal(r: JournalRecord, sessions: Map<string, string | undefined>): TimelineEntry | undefined {
  const d = obj(r.data);
  const session = d?.["session_id"];
  if (r.source !== "claude-code" || d === undefined || typeof session !== "string" || !sessions.has(session)) return undefined;
  const base = { at: r.ts, ref: `journal:${r.id}` };
  const tool = typeof d["tool_name"] === "string" && TOOL_NAME.test(d["tool_name"]) ? d["tool_name"] : "tool";
  const input = obj(d["tool_input"]);
  switch (r.type) {
    case "hook.user-prompt-submit": return { ...base, kind: "request", who: "you", what: "prompt", text: say(d["prompt"], 240) };
    case "hook.session-start": return { ...base, kind: "note", who: "agent", what: "session-start", text: "" };
    case "hook.session-end": return { ...base, kind: "note", who: "agent", what: "session-end", text: "" };
    case "hook.stop": return { ...base, kind: "note", who: "agent", what: "stop", text: "" };
    case "hook.stop-failure": return { ...base, kind: "note", who: "agent", what: "stop-failed", text: "", ok: false };
    case "hook.permission-request": return { ...base, kind: "decision", who: "agent", what: "asked", text: tool };
    case "hook.post-tool-use":
    case "hook.post-tool-use-failure": {
      const ok = r.type === "hook.post-tool-use";
      const file = input?.["file_path"] ?? input?.["notebook_path"];
      if (ok && FILE_TOOLS.has(tool) && typeof file === "string" && file !== "") return { ...base, kind: "file", who: "agent", what: "file", text: say(shownPath(file, sessions.get(session)), 200) };
      const command = tool === "Bash" ? say(input?.["command"], 120) : "";
      return { ...base, kind: "tool", who: "agent", what: ok ? "tool" : "tool-failed", text: command === "" ? tool : `${tool}: ${command}`, ok };
    }
    default: return undefined; // pre-tool-use repeats the post event; other events say nothing a person needs
  }
}

/** The audit line as an entry, when it belongs to the question: its target or its detail names the session or a task. */
function fromAudit(e: AuditEntry, sessions: Set<string>, tasks: Set<string>): TimelineEntry | undefined {
  const d = obj(e.detail);
  const hit = (e.target !== undefined && tasks.has(e.target)) || (typeof d?.["session"] === "string" && sessions.has(d["session"])) || (typeof d?.["task"] === "string" && tasks.has(d["task"]));
  if (!hit) return undefined;
  const a = e.action;
  const kind: TimelineKind = a.startsWith("decision.") ? "decision" : /^(policy|autonomy|action|send)\./.test(a) ? "policy" : "note";
  const behavior = d?.["behavior"];
  const detail = [typeof d?.["tool"] === "string" ? say(d["tool"], 64) : "", typeof d?.["status"] === "string" ? say(d["status"], 20) : "", typeof d?.["rule"] === "string" ? say(d["rule"], 40) : ""].filter((x) => x !== "").join(" ");
  const refused = /refused|deny|held/.test(a) || behavior === "deny";
  return { at: e.ts, kind, who: who(e.actor), what: a === "decision.answer" ? (behavior === "allow" ? "allowed" : "denied") : say(a, 60), text: detail, ...(refused ? { ok: false } : {}), ref: `audit:${e.seq}` };
}

/** The timeline of one question, oldest first, the newest `cap` entries. Pure; the same input gives the same answer. */
export function timelineOf(input: TimelineInput, cap = MAX_ENTRIES): Timeline {
  const { scope } = input;
  const sessions = new Map(scope.sessions.map((s) => [s.id, s.project]));
  const sessionIds = new Set(sessions.keys());
  const taskIds = new Set(scope.tasks.map((t) => t.id));
  const from = Date.parse(scope.from);
  const to = Date.parse(scope.to);
  const inside = (at: string): boolean => { const t = Date.parse(at); return t >= from && t <= to; };
  const all: TimelineEntry[] = [];
  for (const r of input.records) {
    const e = fromJournal(r, sessions);
    const w = scope.sessions.find((s) => s.id === obj(r.data)?.["session_id"]);
    if (e !== undefined && w !== undefined && r.ts >= w.from && r.ts <= w.to) all.push(e);
  }
  for (const a of input.audit) {
    const e = inside(a.ts) ? fromAudit(a, sessionIds, taskIds) : undefined;
    if (e !== undefined) all.push(e);
  }
  for (const t of scope.tasks) {
    if (inside(t.created)) all.push({ at: t.created, kind: "request", who: t.createdBy.kind === "human" ? "you" : "agent", what: "task-created", text: say(t.title, 200), ref: `task:${t.id}` });
  }
  for (const d of scope.delegations) if (inside(d.started)) all.push({ at: d.started, kind: "note", who: "zenarch", what: "handed", text: say(d.lead.replace(/^session:/, "").slice(0, 8), 20), ref: `task:${d.task}` });
  for (const r of input.receipts) {
    if (r.task !== undefined && taskIds.has(r.task) && inside(r.at)) all.push({ at: r.at, kind: "receipt", who: "zenarch", what: r.action === "task.report" ? "report" : "receipt", text: say(r.effect, 200), ref: `receipt:${r.id}` });
  }
  // A problem has no session: it is shown when it was open inside the window. The page says so.
  for (const p of input.problems) {
    const first = Date.parse(p.first);
    const last = Date.parse(p.last);
    if (first > to || last < from) continue;
    const at = new Date(Math.min(Math.max(first, from), to)).toISOString();
    all.push({ at, kind: "problem", who: "zenarch", what: "problem", text: `${p.code} ${say(p.sentence.en, 160)}`, textAr: `${p.code} ${say(p.sentence.ar, 160)}`, ok: false, ref: `problem:${p.code}` });
  }
  const order = all.map((e, i) => ({ e, i })).sort((x, y) => (x.e.at < y.e.at ? -1 : x.e.at > y.e.at ? 1 : x.i - y.i)).map((x) => x.e);
  const entries = order.length > cap ? order.slice(order.length - cap) : order;
  return { entries, total: order.length, capped: order.length > cap, from: scope.from, to: scope.to };
}
