// The reader of the replay timeline (P6-156): it finds the sessions and tasks of a question, reads only the journal
// day files and the audit lines inside the window, and hands them to the pure `timelineOf`. Read only.
// The SQLite index is not used here: the server does not keep it filled while it runs, and it holds no session
// column, so a stale index would answer wrongly. Instead each journal line is tested as text for the session id
// before it is parsed, and the reading stops at the day the session started.
import { existsSync, readFileSync } from "node:fs";
import { auditBetween } from "./audit-read.ts";
import { readDelegations } from "./delegations.ts";
import { Journal, splitLines } from "./journal.ts";
import type { JournalRecord } from "./journal.ts";
import { resolveInside } from "./paths.ts";
import { ProblemLog } from "./problem-log.ts";
import { readReceipts } from "./receipts.ts";
import { readTasks } from "./tasks.ts";
import type { Task } from "./tasks.ts";
import { timelineOf } from "./timeline.ts";
import type { Scope, Subject, Timeline } from "./timeline.ts";

export const SESSION_ID = /^[A-Za-z0-9_-]{1,200}$/;
export const TASK_ID = /^t-[0-9a-f]{8}$/;
/** A session with no start in the journal is looked for this many days back, and no further. */
export const MAX_DAYS = 31;
const SLACK_MS = 60_000;
const DAY_MS = 86_400_000;

/** The journal records of one session between two days (inclusive, newest day read first). Stops at its start. */
export function sessionRecords(home: string, id: string, fromDay?: string, toDay?: string): JournalRecord[] {
  const found: JournalRecord[] = [];
  const days = new Journal(home).days().filter((d) => (fromDay === undefined || d >= fromDay) && (toDay === undefined || d <= toDay)).reverse().slice(0, MAX_DAYS);
  for (const day of days) {
    const file = resolveInside(home, `events/${day}.jsonl`);
    if (!existsSync(file)) continue;
    let started = false;
    for (const text of splitLines(readFileSync(file, "utf8")).lines) {
      if (!text.includes(id)) continue; // a line without the id is never parsed
      try {
        const r = JSON.parse(text) as JournalRecord;
        const data = r.data as { session_id?: unknown } | null;
        if (r.v !== 1 || typeof r.ts !== "string" || typeof r.type !== "string" || data?.session_id !== id) continue;
        found.push(r);
        if (r.type === "hook.session-start") started = true;
      } catch {
        // silent: a torn or damaged line is skipped; the journal check names it
      }
    }
    if (started && fromDay === undefined) break;
  }
  return found.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
}

const iso = (ms: number): string => new Date(ms).toISOString();

/** What the question covers. Undefined when the session or the task is not known. */
export function scopeOf(home: string, subject: Subject, now: Date): { scope: Scope; records: JournalRecord[] } | undefined {
  const delegations = readDelegations(home);
  const all = readTasks(home).tasks;
  if ("session" in subject) {
    const records = sessionRecords(home, subject.session);
    if (records.length === 0) return undefined;
    const held = delegations.filter((d) => d.lead === `session:${subject.session}`);
    const tasks = held.map((d) => all.find((t) => t.id === d.task)).filter((t): t is Task => t !== undefined);
    const from = records[0]!.ts;
    const to = iso(Date.parse(records[records.length - 1]!.ts) + SLACK_MS);
    const project = lastCwd(records);
    return { scope: { sessions: [{ id: subject.session, from, to, ...(project === undefined ? {} : { project }) }], tasks, delegations: held, from, to }, records };
  }
  const task = all.find((t) => t.id === subject.task);
  if (task === undefined) return undefined;
  const held = delegations.filter((d) => d.task === task.id);
  const open = task.status !== "done" && task.status !== "cancelled";
  const sessions: Scope["sessions"] = [];
  const records: JournalRecord[] = [];
  for (const d of held) {
    const id = d.lead.replace(/^session:/, "");
    if (!SESSION_ID.test(id)) continue;
    const to = d.ended === undefined ? now.toISOString() : iso(Date.parse(d.ended) + SLACK_MS);
    const got = sessionRecords(home, id, d.started.slice(0, 10), to.slice(0, 10)).filter((r) => r.ts >= d.started && r.ts <= to);
    records.push(...got);
    const project = lastCwd(got) ?? task.project;
    sessions.push({ id, from: d.started, to, ...(project === undefined ? {} : { project }) });
  }
  const ends = [task.updated, ...sessions.map((s) => s.to)].map((t) => Date.parse(t));
  const to = iso(open ? Math.max(now.getTime(), ...ends) : Math.max(...ends) + SLACK_MS);
  return { scope: { sessions, tasks: [task], delegations: held, from: task.created, to }, records };
}

function lastCwd(records: readonly JournalRecord[]): string | undefined {
  for (let i = records.length - 1; i >= 0; i--) {
    const cwd = (records[i]!.data as { cwd?: unknown } | null)?.cwd;
    if (typeof cwd === "string" && cwd !== "") return cwd;
  }
  return undefined;
}

/** The timeline of a session or a task, or undefined when it is not known. A window of more than MAX_DAYS is cut. */
export function readTimeline(home: string, subject: Subject, now: Date = new Date()): Timeline | undefined {
  const got = scopeOf(home, subject, now);
  if (got === undefined) return undefined;
  const { scope } = got;
  const from = Math.max(Date.parse(scope.from), Date.parse(scope.to) - MAX_DAYS * DAY_MS);
  const audit = auditBetween(home, new Date(from), new Date(scope.to));
  const taskIds = new Set(scope.tasks.map((t) => t.id));
  const receipts = readReceipts(home).receipts.filter((r) => r.task !== undefined && taskIds.has(r.task));
  const problems = new ProblemLog(home).list();
  return timelineOf({ scope, records: got.records, audit, receipts, problems });
}
