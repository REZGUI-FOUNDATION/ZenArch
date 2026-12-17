// The Calendar view of the Tasks tab (P3-020, board answer Q3): one month, each day with the coming runs of
// the recurring tasks (computed by the server, never stored) and the tasks created that day. Days are the
// browser's local days.
import type { TaskCard } from "./tasks.ts";

export interface Run { id: string; title: string; at: string }
export interface Day { key: string; date: number; runs: Run[]; created: TaskCard[] }

/** The local day of an instant as YYYY-MM-DD. Pure. */
export function dayKey(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The first instant of a month and of the next one, local time; month is 0 to 11 and may overflow. Pure. */
export function monthSpan(year: number, month: number): { from: Date; to: Date } {
  return { from: new Date(year, month, 1), to: new Date(year, month + 1, 1) };
}

/** The leading blank cells before day 1 in a grid whose weeks start on Monday. Pure. */
export const leadingBlanks = (from: Date): number => (from.getDay() + 6) % 7;

/** Every day of the month with its runs and its created tasks, oldest first. Pure. */
export function monthDays(year: number, month: number, runs: readonly Run[], tasks: readonly TaskCard[]): Day[] {
  const { from, to } = monthSpan(year, month);
  const days: Day[] = [];
  const index = new Map<string, Day>();
  for (let d = new Date(from); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const day: Day = { key: dayKey(d), date: d.getDate(), runs: [], created: [] };
    days.push(day);
    index.set(day.key, day);
  }
  for (const r of runs) index.get(dayKey(new Date(r.at)))?.runs.push(r);
  for (const t of tasks) if (t.created !== undefined) index.get(dayKey(new Date(t.created)))?.created.push(t);
  return days;
}

/** The runs the server sent, without the broken ones. Pure. */
export function parseRuns(v: unknown): Run[] {
  const list = typeof v === "object" && v !== null ? (v as Record<string, unknown>)["runs"] : undefined;
  if (!Array.isArray(list)) return [];
  return list.filter((r): r is Run => {
    if (typeof r !== "object" || r === null) return false;
    const o = r as Record<string, unknown>;
    return typeof o["id"] === "string" && typeof o["title"] === "string" && typeof o["at"] === "string" && !Number.isNaN(Date.parse(o["at"]));
  });
}

export async function fetchRuns(from: Date, to: Date, doFetch: typeof fetch = fetch): Promise<Run[] | undefined> {
  const q = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  try {
    const res = await doFetch(`/api/tasks/calendar?${q.toString()}`, { cache: "no-store", credentials: "same-origin" });
    return res.ok ? parseRuns(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}
