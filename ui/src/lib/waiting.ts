// The moving mark (P6-146, docs/design/P6-139-nothing-silent.md section 3): when it shows and what it says. Pure.
// A wait shorter than SHOW_MS shows nothing, so a quick answer never flashes. Past LINE_MS the mark adds a line
// that says what it waits for. The sweep itself is CSS on transform and opacity (styles.css, .wmark).

export const SHOW_MS = 300;
export const LINE_MS = 10_000;
/** It never turns for ever: after this the sweep stops and the line says there is no answer. */
export const LATE_MS = 60_000;
export const MIN_SIZE = 16;
export const MAX_SIZE = 96;

export type WaitPhase = "none" | "mark" | "line" | "late";

/** What to show after `elapsedMs` of waiting. A negative or missing time is "none". */
export function waitPhase(elapsedMs: number): WaitPhase {
  if (!(elapsedMs >= SHOW_MS)) return "none";
  if (elapsedMs >= LATE_MS) return "late";
  return elapsedMs >= LINE_MS ? "line" : "mark";
}

/** Milliseconds from now until the phase after `phase` begins, given the time already waited; undefined at the last phase. */
export function nextChange(phase: WaitPhase, elapsedMs: number): number | undefined {
  if (phase === "none") return Math.max(0, SHOW_MS - elapsedMs);
  if (phase === "mark") return Math.max(0, LINE_MS - elapsedMs);
  if (phase === "line") return Math.max(0, LATE_MS - elapsedMs);
  return undefined;
}

/** A size the mark can be drawn at: 16 to 96, whole pixels; anything else falls back to 24. */
export function markSize(size: number): number {
  if (!Number.isFinite(size)) return 24;
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size)));
}
