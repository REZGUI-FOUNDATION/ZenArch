// What ZenArch learns from its repairs (P6-100, design docs/design/P6-090-self-repair.md, part 5). Plain counts, no
// model, all pure: which remedy comes first, when one is worth a promotion from "asks" to "alone", when one goes back
// to "asks". Learning has floors it cannot move, and they are read from the core table here and again at the decision:
// a step that always asks and level 4 are never promoted, and a higher level never jumps before a lower one.
import { levelOf, STEPS } from "./steps-table.ts";

export const PROMOTE_AFTER = 5;
export const DEMOTE_AFTER = 2;
/** A result counts half after 60 days and no more after 180. */
export const HALF_LIFE_DAYS = 60;
export const MAX_AGE_DAYS = 180;
const KEPT = 20;
/** The same fault again this soon after a cure: the cure did not last, so it is not one more success. */
const LASTS_MS = 10 * 60_000;
const DAY_MS = 86_400_000;

/** One measured try: what the independent check said, never what the remedy said. */
export interface Outcome { at: string; ok: boolean; version: string }
export type LessonState = "none" | "promoted" | "demoted";
export interface Lesson {
  /** The steps these results belong to: other steps are another cure. */
  steps: string[];
  outcomes: Outcome[];
  state: LessonState;
  /** Where an undo of the promotion goes back to, and the version it was given for. */
  from?: "none" | "demoted";
  version?: string;
  /** The human looked at this moment: results from before do not count for a promotion or a demotion any more. */
  since?: string;
}
export interface Now { at: Date; version: string }

const sameSteps = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((s, i) => s === b[i]);
const ageDays = (o: Outcome, now: Now): number => Math.max(0, now.at.getTime() - Date.parse(o.at)) / DAY_MS;

/** The results that still count: the same version of the part, and not too old. */
export const fresh = (l: Lesson, now: Now): Outcome[] => l.outcomes.filter((o) => o.version === now.version && ageDays(o, now) < MAX_AGE_DAYS);

/** 0 to 1: the weighted share of successes, with two imaginary tries (one of each), so one lucky try does not win. */
export function score(l: Lesson | undefined, steps: readonly string[], now: Now): number {
  let good = 1;
  let all = 2;
  for (const o of l === undefined || !sameSteps(l.steps, steps) ? [] : fresh(l, now)) {
    const w = 0.5 ** (ageDays(o, now) / HALF_LIFE_DAYS);
    all += w;
    if (o.ok) good += w;
  }
  return good / all;
}

/** How many of the newest results in a row are `ok`, since the human last looked. */
export function inARow(l: Lesson, ok: boolean, now: Now): number {
  const list = fresh(l, now).filter((o) => l.since === undefined || o.at > l.since);
  const stop = list.findLastIndex((o) => o.ok !== ok);
  return list.length - 1 - stop;
}

/** Never level 0 (nothing to allow), never a step that always asks, never level 4. */
export function promotable(steps: readonly string[]): boolean {
  const level = levelOf(steps);
  return level >= 1 && level <= 3 && steps.every((s) => STEPS[s]!.asks !== true);
}

/**
 * The state that holds now. A promotion holds only for the same steps, the same version and while one success still
 * counts; a stored one that breaks a floor holds nothing. A demotion stays until the human looks.
 */
export function stateOf(l: Lesson | undefined, steps: readonly string[], now: Now): LessonState {
  if (l === undefined || l.state === "none") return "none";
  if (l.state === "demoted") return levelOf(steps) === 0 ? "none" : "demoted";
  const holds = promotable(steps) && sameSteps(l.steps, steps) && l.version === now.version && fresh(l, now).some((o) => o.ok);
  return holds ? "promoted" : (l.from ?? "none");
}

/**
 * True when this remedy asks today, could run alone, and earned the question. `alone`: level 3 runs alone already.
 * `foreign`: not the core's own, so it asks at every level until it is promoted.
 */
export function proposed(l: Lesson | undefined, steps: readonly string[], now: Now, alone: boolean, foreign = false): boolean {
  if (l === undefined || !promotable(steps) || !sameSteps(l.steps, steps)) return false;
  const state = stateOf(l, steps, now);
  const asks = state === "demoted" || (state === "none" && (foreign || (levelOf(steps) === 3 && !alone)));
  return asks && inARow(l, true, now) >= PROMOTE_AFTER;
}

/** Add one measured result; two failures in a row put the remedy back to "asks". Level 0 only looks, so it never asks. */
export function learn(l: Lesson | undefined, steps: readonly string[], ok: boolean, now: Now): Lesson {
  const start: Lesson = l === undefined ? { steps: [...steps], outcomes: [], state: "none" }
    : sameSteps(l.steps, steps) ? l : { steps: [...steps], outcomes: [], state: stateOf(l, steps, now) === "demoted" ? "demoted" : "none" };
  const last = start.outcomes.at(-1);
  if (ok && last?.ok === true && now.at.getTime() - Date.parse(last.at) < LASTS_MS) return start;
  const next: Lesson = { ...start, outcomes: [...start.outcomes, { at: now.at.toISOString(), ok, version: now.version }].slice(-KEPT) };
  if (levelOf(steps) === 0 || inARow(next, false, now) < DEMOTE_AFTER) return next;
  const { from: _from, version: _version, ...rest } = next;
  return { ...rest, state: "demoted" };
}

/** The human's yes to a proposal; undefined when nothing is proposed. */
export function promote(l: Lesson | undefined, steps: readonly string[], now: Now, alone: boolean, foreign = false): Lesson | undefined {
  if (l === undefined || !proposed(l, steps, now, alone, foreign)) return undefined;
  return { ...l, state: "promoted", from: stateOf(l, steps, now) === "demoted" ? "demoted" : "none", version: now.version };
}

/** The human's no to a proposal: the count starts again. */
export const refuse = (l: Lesson, now: Now): Lesson => ({ ...l, since: now.at.toISOString() });

/** One click back: a promotion ends where it began, a demotion ends in the core table. The count starts again. */
export function undo(l: Lesson | undefined, now: Now): Lesson | undefined {
  if (l === undefined || l.state === "none") return undefined;
  const { from, version: _version, ...rest } = l;
  return { ...rest, state: l.state === "promoted" ? (from ?? "none") : "none", since: now.at.toISOString() };
}

/**
 * The order of the tries: better first, but only among remedies of the same level, which swap places between them. So a
 * lesson never puts a repair outside ZenArch before one inside it, nor "tell the human" before a cure. A score may be a
 * list: the first number decides, the next one only between equals.
 */
export function inOrder<R extends { steps: string[] }>(remedies: readonly R[], scoreOf: (r: R) => number | number[]): R[] {
  const compare = (a: R, b: R): number => {
    const [x, y] = [[scoreOf(a)].flat(), [scoreOf(b)].flat()];
    return x.map((n, i) => (y[i] ?? 0) - n).find((d) => d !== 0) ?? 0;
  };
  const out = [...remedies];
  const group = (r: R): number => (r.steps.length === 0 ? -1 : levelOf(r.steps));
  for (const g of new Set(remedies.map(group))) {
    const places = remedies.flatMap((r, i) => (group(r) === g ? [i] : []));
    const sorted = places.map((i) => remedies[i]!).sort(compare); // stable: a tie keeps the list's order
    places.forEach((place, i) => (out[place] = sorted[i]!));
  }
  return out;
}
