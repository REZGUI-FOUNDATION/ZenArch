// Quiet hours (P2-092, board decision P2-090 in docs/design/P2-decisions.md section 6): the human's
// hours in which only alerts at or above the chosen level pass (critical by default; critical always
// passes); the rest waits for one digest when the hours end. Off until the human sets them. Kept in the
// control document `quiet-hours.json`; only the human changes it. Times are local, "HH:MM", 24-hour.
import { route } from "./attention.ts";
import type { AttentionLevel } from "./attention.ts";
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";

export const QUIET_DOC = "quiet-hours";

export interface QuietHours {
  on: boolean;
  /** Start, local "HH:MM". */
  from: string;
  /** End, local "HH:MM"; earlier than `from` means the hours go past midnight. */
  to: string;
  /** The lowest level that still passes. */
  passes: AttentionLevel;
}

export const DEFAULT_QUIET: Readonly<QuietHours> = { on: false, from: "22:00", to: "07:00", passes: "critical" };
/** The levels the human may let pass; letting everything pass is turning quiet hours off. */
export const PASS_LEVELS: readonly AttentionLevel[] = ["critical", "decision", "important"];

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minuteOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The settings when valid, else a reason. Pure. */
export function checkQuiet(v: unknown): { ok: true; quiet: QuietHours } | { ok: false; why: string } {
  if (typeof v !== "object" || v === null) return { ok: false, why: "quiet hours are an object" };
  const { on, from, to, passes } = v as Record<string, unknown>;
  if (typeof on !== "boolean") return { ok: false, why: "on is true or false" };
  if (typeof from !== "string" || !TIME.test(from) || typeof to !== "string" || !TIME.test(to)) return { ok: false, why: "from and to are times like 22:00" };
  if (from === to) return { ok: false, why: "from and to must differ" };
  if (typeof passes !== "string" || !PASS_LEVELS.includes(passes as AttentionLevel)) return { ok: false, why: `passes is one of ${PASS_LEVELS.join(", ")}` };
  return { ok: true, quiet: { on, from, to, passes: passes as AttentionLevel } };
}

/** The saved settings; a missing or wrong-shaped document gives the default (off). */
export function readQuiet(home: string): QuietHours {
  const doc = readDoc(home, QUIET_DOC);
  const r = checkQuiet(doc);
  return r.ok ? r.quiet : { ...DEFAULT_QUIET };
}

/** Change the settings. Only the human may; returns the old and new values. */
export function setQuiet(home: string, source: Source, value: unknown): { from: QuietHours; to: QuietHours } {
  if (source.kind !== "human") throw new Error("only the human changes the quiet hours");
  const r = checkQuiet(value);
  if (!r.ok) throw new Error(r.why);
  const before = readQuiet(home);
  writeDoc(home, QUIET_DOC, { v: 1, ...r.quiet });
  return { from: before, to: r.quiet };
}

/** Whether the quiet hours hold at `at` (local time). Pure. */
export function isQuiet(q: QuietHours, at: Date): boolean {
  if (!q.on) return false;
  const m = at.getHours() * 60 + at.getMinutes();
  const a = minuteOf(q.from);
  const b = minuteOf(q.to);
  return a < b ? m >= a && m < b : m >= a || m < b;
}

/** "now" or "digest" for an alert of `level` at `at`. Pure. */
export function routeAt(q: QuietHours, level: AttentionLevel, at: Date): "now" | "digest" {
  return route(level, isQuiet(q, at), q.passes);
}

/** When the quiet hours that hold at `at` end (local), for the digest; undefined when they do not hold. Pure. */
export function quietEnd(q: QuietHours, at: Date): Date | undefined {
  if (!isQuiet(q, at)) return undefined;
  const end = new Date(at);
  end.setHours(Number(q.to.slice(0, 2)), Number(q.to.slice(3, 5)), 0, 0);
  if (end.getTime() <= at.getTime()) end.setDate(end.getDate() + 1);
  return end;
}
