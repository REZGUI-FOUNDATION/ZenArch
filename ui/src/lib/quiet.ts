// Quiet hours in the browser (P2-092): GET /api/attention/quiet reads them, a POST changes them (the
// server takes it only from the human and audits it). In the hours, a Needs-you alert (level "decision")
// makes no sound and no notification unless the human let decisions pass; when the hours end, one
// digest notification counts what waited. Critical alerts always pass (docs/design/P2-decisions.md).
export type PassLevel = "critical" | "decision" | "important";
export interface Quiet { on: boolean; from: string; to: string; passes: PassLevel }

export const QUIET_OFF: Quiet = { on: false, from: "22:00", to: "07:00", passes: "critical" };
const PASSES: readonly PassLevel[] = ["critical", "decision", "important"];
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minuteOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The server's answer, or undefined when it is not one. Pure. */
export function parseQuiet(v: unknown): Quiet | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const { on, from, to, passes } = v as Record<string, unknown>;
  if (typeof on !== "boolean" || typeof from !== "string" || !TIME.test(from) || typeof to !== "string" || !TIME.test(to)) return undefined;
  return typeof passes === "string" && PASSES.includes(passes as PassLevel) ? { on, from, to, passes: passes as PassLevel } : undefined;
}

/** The same rule as the core's isQuiet (src/core/quiet-hours.ts), in local time. Pure. */
export function isQuietAt(q: Quiet, at: Date): boolean {
  if (!q.on || q.from === q.to) return false;
  const m = at.getHours() * 60 + at.getMinutes();
  const a = minuteOf(q.from);
  const b = minuteOf(q.to);
  return a < b ? m >= a && m < b : m >= a || m < b;
}

/** What the quiet hours do to one Needs-you alert decision: hold it, or let the digest out. Pure. */
export function applyQuiet(d: { fresh: readonly string[]; notify: boolean; sound: boolean }, quiet: boolean, passes: PassLevel, held: number): { notify: boolean; sound: boolean; held: number; digest: number } {
  if (quiet && passes === "critical") return { notify: false, sound: false, held: held + d.fresh.length, digest: 0 };
  if (!quiet && held > 0) return { notify: d.notify, sound: d.sound, held: 0, digest: held };
  return { notify: d.notify, sound: d.sound, held, digest: 0 };
}

export async function fetchQuiet(doFetch: typeof fetch = fetch): Promise<Quiet | undefined> {
  try {
    const res = await doFetch("/api/attention/quiet", { credentials: "same-origin" });
    return res.ok ? parseQuiet(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

export async function saveQuiet(q: Quiet, doFetch: typeof fetch = fetch): Promise<{ ok: true; quiet: Quiet } | { ok: false; why?: string }> {
  try {
    const res = await doFetch("/api/attention/quiet", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(q) });
    // silent: a body that cannot be read is judged by the HTTP status just after
    const body = (await res.json().catch(() => undefined)) as Record<string, unknown> | undefined;
    if (!res.ok) return { ok: false, why: typeof body?.["error"] === "string" ? body["error"].slice(0, 200) : `HTTP ${res.status}` };
    const quiet = parseQuiet(body);
    return quiet === undefined ? { ok: false } : { ok: true, quiet };
  } catch {
    return { ok: false };
  }
}
