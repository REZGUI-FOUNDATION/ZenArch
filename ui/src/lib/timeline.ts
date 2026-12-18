// The replay timeline in the page (P6-156): the entries GET /api/timeline sent, checked, the three filters and the day marks.
// View only. The server redacted every text already; React shows it escaped.
import { errorText } from "./why.ts";

export const KINDS = ["request", "tool", "decision", "policy", "file", "problem", "receipt", "note"] as const;
export type Kind = (typeof KINDS)[number];
export type Subject = { session: string } | { task: string };
export const FILTERS = ["all", "decisions", "files", "problems"] as const;
export type Filter = (typeof FILTERS)[number];

export interface Entry { at: string; kind: Kind; who: string; text: string; textAr?: string; what: string; ok?: boolean; ref: string }
export interface View { entries: Entry[]; total: number; capped: boolean }

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

function isEntry(v: unknown): v is Entry {
  const e = obj(v);
  return e !== undefined && ["at", "who", "text", "what", "ref"].every((k) => typeof e[k] === "string") && (KINDS as readonly string[]).includes(e["kind"] as string) && Number.isFinite(Date.parse(e["at"] as string));
}

/** The entries the server sent, without the broken ones, in the order it sent (time order). Pure. */
export function parseTimeline(v: unknown): View {
  const o = obj(v);
  const entries = Array.isArray(o?.["entries"]) ? (o["entries"] as unknown[]).filter(isEntry) : [];
  return { entries, total: typeof o?.["total"] === "number" ? o["total"] : entries.length, capped: o?.["capped"] === true };
}

/** What a chip keeps. A step that failed or was refused counts as a problem as well. Pure. */
export function keeps(filter: Filter, e: Entry): boolean {
  if (filter === "all") return true;
  if (filter === "decisions") return e.kind === "decision" || e.kind === "policy";
  if (filter === "files") return e.kind === "file";
  return e.kind === "problem" || e.ok === false;
}

export const counts = (entries: readonly Entry[]): Record<Filter, number> => Object.fromEntries(FILTERS.map((f) => [f, entries.filter((e) => keeps(f, e)).length])) as Record<Filter, number>;

/** The local day of each entry, and whether it starts a new day (the list then shows the date once). Pure. */
export function dayMarks(entries: readonly Entry[]): boolean[] {
  let last = "";
  return entries.map((e) => { const d = new Date(e.at).toDateString(); const first = d !== last; last = d; return first; });
}

/** The label key of an entry: its own code when the page has a word for it, else "other". */
export const KNOWN_WHAT = ["prompt", "task-created", "handed", "session-start", "session-end", "stop", "stop-failed", "asked", "allowed", "denied", "tool", "tool-failed", "file", "report", "receipt", "problem"] as const;
export const whatOf = (e: Entry): (typeof KNOWN_WHAT)[number] | "other" => ((KNOWN_WHAT as readonly string[]).includes(e.what) ? (e.what as (typeof KNOWN_WHAT)[number]) : "other");

export type Fetched = { ok: true; view: View } | { ok: false; status: number; why?: string };

export async function fetchTimeline(subject: Subject, doFetch: typeof fetch = fetch): Promise<Fetched> {
  const q = "session" in subject ? `session=${encodeURIComponent(subject.session)}` : `task=${encodeURIComponent(subject.task)}`;
  try {
    const res = await doFetch(`/api/timeline?${q}`, { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) {
      const why = errorText(await res.text());
      return { ok: false, status: res.status, ...(why === undefined ? {} : { why }) };
    }
    return { ok: true, view: parseTimeline(await res.json()) };
  } catch {
    // silent: a read: no answer is shown as "could not read it", with a button to try again
    return { ok: false, status: 0 };
  }
}
