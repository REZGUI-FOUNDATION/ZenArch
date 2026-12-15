// Calendar events from iCalendar files (task P9-002, design docs/design/P9-001-life-dashboard.md). Pure: text in,
// events out; no file, clock or network access. Reads VEVENT with DTSTART, DTEND, SUMMARY, LOCATION and STATUS.
// Times are UTC, a TZID that Intl knows, or floating local time; an unknown TZID is read as local time and marked.
// Repeats: FREQ DAILY, WEEKLY (BYDAY) and MONTHLY (one BYMONTHDAY), with INTERVAL, COUNT and UNTIL; any other
// rule shows the first time only and is marked. Calendar entries are S2 (P4-029): they are never sent.
import { localToUtc } from "./recurrence.ts";
import type { Label } from "./sensitivity.ts";

/** Every calendar entry carries this label, so the send gate holds it for any destination below S2. */
export const CALENDAR_LABEL: Label = Object.freeze({ level: "S2", reason: "calendar entry" });

export interface Repeat { freq: "DAILY" | "WEEKLY" | "MONTHLY"; interval: number; count?: number; until?: number; byDay?: number[]; byMonthDay?: number }
interface Wall { y: number; m: number; d: number; h: number; mi: number; s: number }
export interface IcsEvent {
  summary: string;
  location?: string;
  status?: string;
  allDay: boolean;
  /** The local wall time of the start, read in `zone`. */
  wall: Wall;
  zone: string;
  /** Length in milliseconds (end minus start). */
  length: number;
  repeat?: Repeat;
  tzNotRead?: true;
  repeatNotRead?: true;
}
export interface Occurrence { summary: string; location?: string; status?: string; allDay: boolean; start: string; end: string; tzNotRead?: true; repeatNotRead?: true }

const MAX_TEXT = 500;
const MAX_EVENTS = 5_000;
/** Never expand more repeats than this for one event and one day. */
const MAX_STEPS = 5_000;
const DAY_MS = 86_400_000;
const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const DATE = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/;

const knownZone = (z: string): boolean => {
  try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return true; } catch { return false; }
};
const unescape = (v: string): string => v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c)).slice(0, MAX_TEXT);

interface Prop { name: string; params: Record<string, string>; value: string }
function readProp(line: string): Prop | undefined {
  const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  if (colon <= 0) return undefined;
  const [name = "", ...rest] = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const p of rest) { const eq = p.indexOf("="); if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, ""); }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

// A DATE or DATE-TIME as a wall time and its zone; undefined when it is not a date.
function readTime(p: Prop, timeZone: string): { wall: Wall; zone: string; allDay: boolean; tzNotRead?: true } | undefined {
  const m = DATE.exec(p.value.trim());
  if (!m) return undefined;
  const wall = { y: +m[1]!, m: +m[2]!, d: +m[3]!, h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0) };
  if (wall.m < 1 || wall.m > 12 || wall.d < 1 || wall.d > 31 || wall.h > 23 || wall.mi > 59 || wall.s > 60) return undefined;
  const allDay = m[4] === undefined;
  if (m[7] === "Z") return { wall, zone: "UTC", allDay };
  const tz = p.params["TZID"];
  if (tz === undefined || allDay) return { wall, zone: timeZone, allDay };
  return knownZone(tz) ? { wall, zone: tz, allDay } : { wall, zone: timeZone, allDay, tzNotRead: true };
}

const instant = (w: Wall, zone: string): number => localToUtc(w.y, w.m, w.d, w.h, w.mi, zone) + w.s * 1000;

function readRepeat(value: string, timeZone: string): Repeat | undefined {
  const parts: Record<string, string> = {};
  for (const kv of value.split(";")) { const [k, v] = kv.split("="); if (k && v !== undefined) parts[k.toUpperCase()] = v.toUpperCase(); }
  const known = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "WKST"]);
  if (Object.keys(parts).some((k) => !known.has(k))) return undefined;
  const freq = parts["FREQ"];
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY") return undefined;
  const interval = parts["INTERVAL"] === undefined ? 1 : Number(parts["INTERVAL"]);
  if (!Number.isInteger(interval) || interval < 1 || interval > 1000) return undefined;
  const r: Repeat = { freq, interval };
  if (parts["COUNT"] !== undefined) { const c = Number(parts["COUNT"]); if (!Number.isInteger(c) || c < 1) return undefined; r.count = c; }
  if (parts["UNTIL"] !== undefined) { const t = readTime({ name: "UNTIL", params: {}, value: parts["UNTIL"] }, timeZone); if (!t) return undefined; r.until = instant(t.wall, t.zone) + (t.allDay ? DAY_MS - 1 : 0); }
  if (parts["BYDAY"] !== undefined) {
    if (freq !== "WEEKLY") return undefined;
    const days = parts["BYDAY"].split(",").map((d) => DAYS.indexOf(d));
    if (days.some((d) => d < 0)) return undefined;
    r.byDay = [...new Set(days)].sort((a, b) => a - b);
  }
  if (parts["BYMONTHDAY"] !== undefined) {
    const d = Number(parts["BYMONTHDAY"]);
    if (freq !== "MONTHLY" || !Number.isInteger(d) || d < 1 || d > 31) return undefined;
    r.byMonthDay = d;
  }
  return r;
}

/** The events of one iCalendar text, read in the user's time zone for floating and all-day times. Pure. */
export function parseIcs(text: string, timeZone: string): { events: IcsEvent[]; skipped: number } {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events: IcsEvent[] = [];
  let skipped = 0;
  let props: Prop[] | undefined;
  let depth = 0;
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper === "BEGIN:VEVENT" && props === undefined) { props = []; depth = 0; continue; }
    if (props === undefined) continue;
    if (upper.startsWith("BEGIN:")) { depth++; continue; }
    if (upper.startsWith("END:") && depth > 0) { depth--; continue; }
    if (upper === "END:VEVENT") {
      const ev = toEvent(props, timeZone);
      if (ev && events.length < MAX_EVENTS) events.push(ev); else skipped++;
      props = undefined;
      continue;
    }
    if (depth === 0) { const p = readProp(line); if (p) props.push(p); }
  }
  return { events, skipped };
}

function toEvent(props: Prop[], timeZone: string): IcsEvent | undefined {
  const get = (n: string) => props.find((p) => p.name === n);
  const startProp = get("DTSTART");
  const start = startProp && readTime(startProp, timeZone);
  if (!start) return undefined;
  const endProp = get("DTEND");
  const end = endProp && readTime(endProp, timeZone);
  const from = instant(start.wall, start.zone);
  const to = end ? instant(end.wall, end.zone) : from + (start.allDay ? DAY_MS : 0);
  const ev: IcsEvent = { summary: unescape(get("SUMMARY")?.value ?? ""), allDay: start.allDay, wall: start.wall, zone: start.zone, length: Math.max(0, to - from) };
  const location = get("LOCATION")?.value;
  if (location) ev.location = unescape(location);
  const status = get("STATUS")?.value;
  if (status) ev.status = status.toUpperCase().slice(0, 20);
  if (start.tzNotRead || end?.tzNotRead) ev.tzNotRead = true;
  const rule = get("RRULE");
  if (rule) { const r = readRepeat(rule.value, timeZone); if (r) ev.repeat = r; else ev.repeatNotRead = true; }
  return ev;
}

// The wall dates of an event's occurrences, in order, as day offsets from its first day. No end of its own.
function* dayOffsets(ev: IcsEvent): Generator<number> {
  const r = ev.repeat;
  if (!r) { yield 0; return; }
  const first = Date.UTC(ev.wall.y, ev.wall.m - 1, ev.wall.d);
  if (r.freq === "DAILY") { for (let k = 0; ; k++) yield k * r.interval; }
  if (r.freq === "WEEKLY") {
    const dow = new Date(first).getUTCDay();
    const monday = -((dow + 6) % 7);
    const days = [...(r.byDay ?? [dow])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    for (let w = 0; ; w += r.interval) for (const d of days) { const off = monday + w * 7 + ((d + 6) % 7); if (off >= 0) yield off; }
  }
  const day = r.byMonthDay ?? ev.wall.d;
  for (let k = 0; ; k += r.interval) {
    const y = ev.wall.y + Math.floor((ev.wall.m - 1 + k) / 12);
    const m = ((ev.wall.m - 1 + k) % 12) + 1;
    const date = Date.UTC(y, m - 1, day);
    if (new Date(date).getUTCMonth() !== m - 1) continue;
    if (date >= first) yield Math.round((date - first) / DAY_MS);
  }
}

/** The occurrences that overlap one local day (`YYYY-MM-DD`) in the user's time zone, earliest first. Pure. */
export function eventsOn(events: readonly IcsEvent[], day: string, timeZone: string): Occurrence[] {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const from = localToUtc(y, m, d, 0, 0, timeZone);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const to = localToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, timeZone);
  const out: Occurrence[] = [];
  for (const ev of events) {
    let n = 0;
    for (const off of dayOffsets(ev)) {
      if (++n > MAX_STEPS) break;
      const date = new Date(Date.UTC(ev.wall.y, ev.wall.m - 1, ev.wall.d) + off * DAY_MS);
      const start = instant({ ...ev.wall, y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() }, ev.zone);
      if (ev.repeat?.count !== undefined && n > ev.repeat.count) break;
      if (ev.repeat?.until !== undefined && start > ev.repeat.until) break;
      if (start >= to) break;
      const end = start + ev.length;
      if (end > from || (ev.length === 0 && start >= from)) {
        const o: Occurrence = { summary: ev.summary, allDay: ev.allDay, start: new Date(start).toISOString(), end: new Date(end).toISOString() };
        if (ev.location) o.location = ev.location;
        if (ev.status) o.status = ev.status;
        if (ev.tzNotRead) o.tzNotRead = true;
        if (ev.repeatNotRead) o.repeatNotRead = true;
        out.push(o);
      }
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
