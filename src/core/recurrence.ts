// Recurring tasks (P3-001, P3-014): the rule and the next time it runs. Pure; no clock, no files.
// A rule is read in the user's local time zone: { every: "day" | "week" | "month", at: "HH:MM",
// days?: weekdays 0-6 (Sunday is 0, week only), day?: 1-28 (month only) }, or a one-off reminder
// { once: "YYYY-MM-DDTHH:MM" } that runs one time only (P9-004). Days 29 to 31 are refused so
// every month has the day. A local time that does not exist (the hour skipped when clocks go forward) runs
// at the same instant the hour before the change would give, so one hour later on the wall clock; a local
// time that happens twice (clocks go back) runs the first time.

export interface Repeating {
  every: "day" | "week" | "month";
  at: string;
  days?: number[];
  day?: number;
}
/** A one-off reminder at a local date and time (P9-004). */
export interface Once { once: string }
export type Recurrence = Repeating | Once;

const ONCE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

function parseOnce(r: Record<string, unknown>): Once | { error: string } {
  if (Object.keys(r).length !== 1) return { error: "a one-off reminder has only the field once" };
  const m = typeof r["once"] === "string" ? ONCE.exec(r["once"]) : null;
  const [y, mo, d] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  const real = new Date(Date.UTC(y, mo - 1, d));
  if (!m || real.getUTCMonth() !== mo - 1 || real.getUTCDate() !== d) return { error: "once is a local date and time YYYY-MM-DDTHH:MM" };
  return { once: r["once"] as string };
}

const AT = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_MS = 86_400_000;
/** One year and a few days covers every rule; past it, the rule cannot match. */
const SEARCH_DAYS = 400;

/** The rule from an untrusted value, or a plain sentence saying what is wrong. Pure. */
export function parseRecurrence(v: unknown): Recurrence | { error: string } {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { error: "the rule is not an object" };
  const r = v as Record<string, unknown>;
  if ("once" in r) return parseOnce(r);
  const extra = Object.keys(r).filter((k) => !["every", "at", "days", "day"].includes(k));
  if (extra.length > 0) return { error: `unknown field: ${extra[0]}` };
  const { every, at, days, day } = r;
  if (every !== "day" && every !== "week" && every !== "month") return { error: "every is day, week or month" };
  if (typeof at !== "string" || !AT.test(at)) return { error: "at is a time HH:MM from 00:00 to 23:59" };
  if (every === "week") {
    if (!Array.isArray(days) || days.length === 0 || days.length > 7) return { error: "a weekly rule needs days, 0 (Sunday) to 6" };
    if (!days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) || new Set(days).size !== days.length) return { error: "days are distinct whole numbers 0 to 6" };
    if (day !== undefined) return { error: "day is only for a monthly rule" };
    return { every, at, days: [...(days as number[])].sort((a, b) => a - b) };
  }
  if (days !== undefined) return { error: "days are only for a weekly rule" };
  if (every === "month") {
    if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > 28) return { error: "a monthly rule needs day, 1 to 28" };
    return { every, at, day };
  }
  if (day !== undefined) return { error: "day is only for a monthly rule" };
  return { every, at };
}

interface Local { y: number; m: number; d: number; h: number; mi: number; s: number }

function localParts(utcMs: number, timeZone: string): Local {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(utcMs))) if (part.type !== "literal") p[part.type] = Number(part.value);
  return { y: p["year"] ?? 0, m: p["month"] ?? 1, d: p["day"] ?? 1, h: p["hour"] ?? 0, mi: p["minute"] ?? 0, s: p["second"] ?? 0 };
}

/** The zone's offset from UTC at an instant, in milliseconds. */
function offsetAt(utcMs: number, timeZone: string): number {
  const l = localParts(utcMs, timeZone);
  return Date.UTC(l.y, l.m - 1, l.d, l.h, l.mi, l.s) - Math.floor(utcMs / 1000) * 1000;
}

/** The instant of a local wall time in a zone (see the header for skipped and doubled hours). */
export function localToUtc(y: number, m: number, d: number, h: number, mi: number, timeZone: string): number {
  const wall = Date.UTC(y, m - 1, d, h, mi);
  const first = offsetAt(wall, timeZone);
  const t1 = wall - first;
  const second = offsetAt(t1, timeZone);
  if (second === first) return t1;
  const t2 = wall - second;
  return offsetAt(t2, timeZone) === second ? Math.min(t1, t2) : t1;
}

/** The first run strictly after `after`, as a Date; throws on a rule that parseRecurrence refuses, or a one-off time that has passed. Pure. */
export function nextRun(rule: Recurrence, after: Date, timeZone: string): Date {
  const at = runAfter(rule, after, timeZone);
  if (at === undefined) throw new Error("the reminder time has passed");
  return at;
}

/** Like nextRun, but a one-off reminder whose time has passed gives undefined. Pure. */
export function runAfter(rule: Recurrence, after: Date, timeZone: string): Date | undefined {
  const checked = parseRecurrence(rule);
  if ("error" in checked) throw new Error(checked.error);
  if ("once" in checked) {
    const [date, time] = checked.once.split("T") as [string, string];
    const [y, m, d] = date.split("-").map(Number) as [number, number, number];
    const [h, mi] = time.split(":").map(Number) as [number, number];
    const at = localToUtc(y, m, d, h, mi, timeZone);
    return at > after.getTime() ? new Date(at) : undefined;
  }
  const [h, mi] = checked.at.split(":").map(Number) as [number, number];
  const start = localParts(after.getTime(), timeZone);
  const base = Date.UTC(start.y, start.m - 1, start.d);
  for (let i = 0; i < SEARCH_DAYS; i++) {
    const day = new Date(base + i * DAY_MS);
    const y = day.getUTCFullYear();
    const m = day.getUTCMonth() + 1;
    const d = day.getUTCDate();
    if (checked.every === "week" && !(checked.days ?? []).includes(day.getUTCDay())) continue;
    if (checked.every === "month" && d !== checked.day) continue;
    const at = localToUtc(y, m, d, h, mi, timeZone);
    if (at > after.getTime()) return new Date(at);
  }
  throw new Error("the rule has no run in the next year");
}
