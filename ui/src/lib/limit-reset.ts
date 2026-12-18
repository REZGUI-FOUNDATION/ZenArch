// When a used-up Claude plan comes back (P6-163, audit 18/12/2026): read from Claude's own words in the error, for example
// "You've hit your session limit · resets 3:45pm" (docs: https://code.claude.com/docs/en/errors). Defensive: anything it
// cannot read surely gives undefined, and the page then says no time. Pure, no DOM.

const RESET = /\bresets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?(?:\s*\(([^)]+)\))?/i;

/** The hour and minute of the reset in Claude's words, or undefined. A named time zone other than `zone` gives undefined. */
export function resetClock(text: string, zone?: string): { h: number; m: number } | undefined {
  const r = RESET.exec(text);
  if (r === null) return undefined;
  let h = Number(r[1]);
  const m = r[2] === undefined ? 0 : Number(r[2]);
  const half = r[3]?.toLowerCase().replace(/\./g, "");
  if (m > 59) return undefined;
  if (half !== undefined) {
    if (h < 1 || h > 12) return undefined;
    h = (h % 12) + (half === "pm" ? 12 : 0);
  } else if (h > 23) return undefined;
  const named = r[4]?.trim();
  if (named !== undefined && zone !== undefined && named.includes("/") && named !== zone) return undefined;
  return { h, m };
}

/** The next moment at that clock time, from `now` (today, or tomorrow when it has passed). */
export function nextReset(c: { h: number; m: number }, now: Date): Date {
  const at = new Date(now);
  at.setHours(c.h, c.m, 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at;
}

/** The reset moment of an error text, or undefined. The browser's own time zone is the one Claude prints for this PC. */
export function resetAt(text: string, now: Date, zone: string | undefined = localZone()): Date | undefined {
  const c = resetClock(text, zone);
  return c === undefined ? undefined : nextReset(c, now);
}

function localZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // silent: no zone known: a time with a named zone is still shown (Claude prints this PC's zone)
    return undefined;
  }
}
