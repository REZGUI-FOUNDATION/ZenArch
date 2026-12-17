// Recurring tasks (P3-001, P3-015): templates in the control log `recurring`, and a scheduler that creates
// each due task once. It runs only while ZenArch runs. A run is "missed" when its time is more than
// GRACE_MS before the tick that sees it. Missed runs are counted in one audit line. At start, a template
// that missed runs while ZenArch was off gets one catch-up run, however many it missed (P3-017, board answer
// Q2 of 15/12/2026); later ticks skip missed runs. The log keeps the last run of each template, so a
// restart never creates a task twice.
import { clearProblem, reportProblem } from "./problem-log.ts";
import { randomBytes } from "node:crypto";
import { appendRecord, readRecords } from "./control.ts";
import type { Source } from "./control.ts";
import { nextRun, parseRecurrence, runAfter } from "./recurrence.ts";
import type { Recurrence } from "./recurrence.ts";
import { checkFields, createTask } from "./tasks.ts";
import type { TaskFields } from "./tasks.ts";

export const RECURRING_LOG = "recurring";
export const TICK_MS = 60_000;
/** A run seen by a tick at most this late is on time (one tick plus a minute of slack). */
export const GRACE_MS = 2 * 60_000;
/** Never count more missed runs than this in one tick (a minute rule off for years). */
const MAX_COUNT = 10_000;

export interface Template {
  id: string;
  fields: TaskFields;
  rule: Recurrence;
  timeZone: string;
  archived: boolean;
  /** The time of the last run handled (created or skipped), or the creation time. */
  last: string;
}

export type AuditFn = (entry: { action: string; target: string; detail: unknown }) => void;

/** The templates from the log. Pure fold; unknown or bad records are skipped. */
export function readTemplates(home: string): Template[] {
  const byId = new Map<string, Template>();
  for (const r of readRecords(home, RECURRING_LOG).records) {
    const d = (typeof r.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
    const t = byId.get(r.id);
    if (r.op === "recurring.create" && t === undefined) {
      const rule = parseRecurrence(d["rule"]);
      const fields = checkFields(d["fields"], true);
      if ("error" in rule || "error" in fields || typeof d["timeZone"] !== "string") continue;
      byId.set(r.id, { id: r.id, fields, rule, timeZone: d["timeZone"], archived: false, last: r.ts });
    } else if (t !== undefined && (r.op === "recurring.run" || r.op === "recurring.skip") && typeof d["at"] === "string") t.last = d["at"];
    else if (t !== undefined && r.op === "recurring.archive") t.archived = true;
  }
  return [...byId.values()];
}

/** Save a new template; returns its id. The zone is checked by computing one run. */
export function createTemplate(home: string, source: Source, input: { fields: unknown; rule: unknown; timeZone: string }, now: Date = new Date()): string {
  const fields = checkFields(input.fields, true);
  if ("error" in fields) throw new Error(fields.error);
  const rule = parseRecurrence(input.rule);
  if ("error" in rule) throw new Error(rule.error);
  nextRun(rule, now, input.timeZone); // throws a RangeError on an unknown zone
  const id = `r-${randomBytes(4).toString("hex")}`;
  appendRecord(home, RECURRING_LOG, { source, op: "recurring.create", id, data: { fields, rule, timeZone: input.timeZone } }, now);
  return id;
}

export function archiveTemplate(home: string, source: Source, id: string, now?: Date): void {
  if (!readTemplates(home).some((t) => t.id === id)) throw new Error("no recurring task has this id");
  appendRecord(home, RECURRING_LOG, { source, op: "recurring.archive", id }, now);
}

/**
 * One scheduler pass: create the task of each template due now, and count missed runs. With `catchUp` (the
 * first pass after start), a template whose latest run was missed still gets one task for it. Returns the
 * new task ids.
 */
export function tick(home: string, now: Date, audit: AuditFn = () => undefined, options: { catchUp?: boolean } = {}): string[] {
  const created: string[] = [];
  for (const t of readTemplates(home)) {
    if (t.archived) continue;
    const due: Date[] = [];
    let at = runAfter(t.rule, new Date(t.last), t.timeZone);
    while (at !== undefined && at.getTime() <= now.getTime() && due.length < MAX_COUNT) {
      due.push(at);
      at = runAfter(t.rule, at, t.timeZone);
    }
    const latest = due.at(-1);
    if (latest === undefined) continue;
    const onTime = now.getTime() - latest.getTime() <= GRACE_MS;
    const catchUp = !onTime && options.catchUp === true;
    const missed = onTime || catchUp ? due.length - 1 : due.length;
    const source: Source = { kind: "automation", id: t.id };
    if (missed > 0) audit({ action: "task.recurring.missed", target: t.id, detail: { count: missed, last: latest.toISOString() } });
    if (onTime || catchUp) {
      const status = t.fields.assignee ? "ready" : "inbox";
      const task = createTask(home, source, t.fields, { status, recurring: t.id }, now);
      const data = { at: latest.toISOString(), task: task.id, ...(catchUp ? { catchUp: true } : {}) };
      appendRecord(home, RECURRING_LOG, { source, op: "recurring.run", id: t.id, data }, now);
      audit({ action: "task.recurring.run", target: t.id, detail: { task: task.id, at: latest.toISOString(), ...(catchUp ? { catchUp: true } : {}) } });
      created.push(task.id);
    } else appendRecord(home, RECURRING_LOG, { source, op: "recurring.skip", id: t.id, data: { at: latest.toISOString(), count: missed } }, now);
    // A one-off reminder has no later run: it archives itself once handled (P9-004).
    if ("once" in t.rule) appendRecord(home, RECURRING_LOG, { source, op: "recurring.archive", id: t.id }, now);
  }
  return created;
}

/** Run `tick` now and once a minute; a failure never stops the server. */
export function startRecurring(home: string, audit: AuditFn, everyMs: number = TICK_MS): { stop(): void } {
  let first = true;
  const run = (): void => {
    try {
      tick(home, new Date(), audit, { catchUp: first });
      first = false;
      clearProblem("ZEN-TASK-02");
    } catch {
      // a scheduler failure never stops the server; the next tick tries again (still as the first pass)
      reportProblem("ZEN-TASK-02");
    }
  };
  run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}

/** The longest span `runsBetween` covers: a month view with its leading and trailing days. */
export const CALENDAR_MAX_DAYS = 42;
const CALENDAR_MAX_RUNS = 2_000;

/**
 * The coming runs of the live templates from `from` (or `now` if later) up to `to`, for the calendar
 * (P3-020). Computed, never stored; a minute-by-minute rule is cut at CALENDAR_MAX_RUNS. Pure.
 */
export function runsBetween(templates: readonly Template[], from: Date, to: Date, now: Date): { id: string; title: string; at: string }[] {
  if (to.getTime() - from.getTime() > CALENDAR_MAX_DAYS * 86_400_000) throw new RangeError(`the span is at most ${CALENDAR_MAX_DAYS} days`);
  const start = new Date(Math.max(from.getTime(), now.getTime()) - 1);
  const out: { id: string; title: string; at: string }[] = [];
  for (const t of templates) {
    if (t.archived) continue;
    for (let at = runAfter(t.rule, start, t.timeZone); at !== undefined && at.getTime() < to.getTime() && out.length < CALENDAR_MAX_RUNS; at = runAfter(t.rule, at, t.timeZone)) {
      out.push({ id: t.id, title: t.fields.title ?? "", at: at.toISOString() });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
