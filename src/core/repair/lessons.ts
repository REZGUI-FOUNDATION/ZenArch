// Where the lessons live (P6-100): control/repair-lessons.json, one entry per symptom and remedy. Agents cannot write
// there (fixed deny case D2), and the results come from the engine itself, never from the journal or a text. A
// missing or damaged document teaches nothing: the core table alone decides. Only the human answers a proposal or
// undoes a lesson, and each change of state is one audit line with the two ids.
import { readFileSync } from "node:fs";
import { z } from "zod";

import { AuditLog } from "../audit.ts";
import { readDoc, writeDoc } from "../control.ts";
import type { Source } from "../control.ts";
import { readHalt } from "../halt.ts";
import type { Symptom } from "./check.ts";
import { fresh, inARow, learn, promote, proposed, refuse, score, stateOf, undo } from "./learning.ts";
import type { Lesson, LessonState, Now } from "./learning.ts";
import type { Origin, Remedy } from "./remedies.ts";
import { levelOf } from "./steps-table.ts";
import type { RepairLevel } from "./steps-table.ts";

export const LESSONS_DOC = "repair-lessons";
const MAX_LESSONS = 200;

const lesson = z.object({
  steps: z.array(z.string()).min(1).max(5),
  outcomes: z.array(z.object({ at: z.iso.datetime(), ok: z.boolean(), version: z.string() })),
  state: z.enum(["none", "promoted", "demoted"]),
  from: z.enum(["none", "demoted"]).optional(),
  version: z.string().optional(),
  since: z.iso.datetime().optional(),
});

/** The version a lesson belongs to: the major one, and before 1.0 the minor one, which may break as much. Pure. */
export function majorOf(version: string): string {
  const [major = "0", minor = "0"] = version.split(".");
  return major === "0" ? `0.${minor}` : major;
}
// Every part repaired today is ZenArch's own, so its version is ZenArch's. A third-party plugin will bring its own.
const VERSION = majorOf((JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { version: string }).version);
export const moment = (at: Date): Now => ({ at, version: VERSION });

const keyOf = (symptom: string, remedy: string): string => `${symptom}/${remedy}`;

type Lessons = Record<string, Lesson>;
/** Throws when the document is damaged. An entry with another shape is left out. */
function load(home: string): Lessons {
  const d = readDoc(home, LESSONS_DOC) as { v?: unknown; lessons?: unknown } | undefined;
  const out: Lessons = {};
  if (d?.v !== 1 || typeof d.lessons !== "object" || d.lessons === null) return out;
  for (const [key, value] of Object.entries(d.lessons)) {
    const one = lesson.safeParse(value);
    if (one.success && /^[a-z0-9-]{1,64}\/[a-z0-9-]{1,64}$/.test(key)) out[key] = one.data as Lesson;
  }
  return out;
}
const read = (home: string): Lessons => {
  try {
    return load(home);
  } catch {
    return {};
  }
};
function save(home: string, all: Lessons): void {
  // The entries touched last stay: `save` is always called with the changed one at the end.
  writeDoc(home, LESSONS_DOC, { v: 1, lessons: Object.fromEntries(Object.entries(all).slice(-MAX_LESSONS)) } as { v: number });
}
const put = (all: Lessons, key: string, value: Lesson): Lessons => {
  const { [key]: _old, ...rest } = all;
  return { ...rest, [key]: value };
};

/** What a lesson says about this repair now; `none` for anything unknown. */
export function lessonState(home: string, symptom: unknown, remedy: string, steps: readonly string[], at: Date): LessonState {
  return typeof symptom === "string" ? stateOf(read(home)[keyOf(symptom, remedy)], steps, moment(at)) : "none";
}

/** The lesson of one remedy, if there is one. */
export const lessonOf = (home: string, r: Remedy): Lesson | undefined => read(home)[keyOf(r.symptom, r.id)];

/**
 * The score of each remedy, from one reading of the document: first what happened on this PC, then those that run
 * alone before those that ask, and only among those that ask the record from elsewhere.
 */
export function scoreOf(home: string, at: Date): (r: Remedy) => number[] {
  const all = read(home);
  const now = moment(at);
  return (r) => {
    const l = all[keyOf(r.symptom, r.id)];
    const state = stateOf(l, r.steps, now);
    const asks = state === "demoted" || (r.origin !== undefined && state !== "promoted");
    return [score(l, r.steps, now), asks ? 0 : 1, asks && r.record !== undefined ? (r.record.successes + 1) / (r.record.tries + 2) : 0.5];
  };
}

/** The engine measured one try. Never throws: a lesson that cannot be kept never stops a repair. */
export function recordOutcome(home: string, symptom: string, r: Remedy, ok: boolean, at: Date): void {
  try {
    const all = load(home);
    const key = keyOf(symptom, r.id);
    const before = stateOf(all[key], r.steps, moment(at));
    const next = learn(all[key], r.steps, ok, moment(at));
    save(home, put(all, key, next));
    if (next.state === "demoted" && before !== "demoted") new AuditLog(home).append({ actor: "automation:repair", action: "repair.lesson", target: r.id, detail: { symptom, op: "demote" } }, { at });
  } catch {
    // silent: a damaged document, a full disk or a damaged audit log: their own checks say so
  }
}

export interface LessonView {
  symptom: Symptom;
  remedy: string;
  cause: string;
  level: RepairLevel;
  origin: "core" | Origin;
  state: LessonState;
  /** A promotion waits for the human's yes. */
  proposed: boolean;
  /** The evidence: results that still count, the newest successes and failures in a row, and the newest result. */
  tries: number;
  successes: number;
  successesInARow: number;
  failuresInARow: number;
  last: { at: string; ok: boolean };
}

/** Every lesson about a remedy ZenArch still has, with its evidence. `alone`: level 3 runs alone already. */
export function lessonsView(home: string, remedies: readonly Remedy[], alone: boolean, at: Date): LessonView[] {
  const now = moment(at);
  return Object.entries(read(home)).flatMap(([key, l]): LessonView[] => {
    const r = remedies.find((x) => keyOf(x.symptom, x.id) === key);
    const last = l.outcomes.at(-1);
    if (r === undefined || last === undefined) return [];
    const counted = fresh(l, now);
    return [{
      symptom: r.symptom, remedy: r.id, cause: r.cause, level: levelOf(r.steps), origin: r.origin ?? "core", state: stateOf(l, r.steps, now), proposed: proposed(l, r.steps, now, alone, r.origin !== undefined),
      tries: counted.length, successes: counted.filter((o) => o.ok).length, successesInARow: inARow(l, true, now), failuresInARow: inARow(l, false, now), last: { at: last.at, ok: last.ok },
    }];
  });
}

export class LessonRefused extends Error {
  override name = "LessonRefused";
}
export type LessonOp = "promote" | "refuse" | "undo";

/** The human answers a proposal (`promote`, `refuse`) or takes a lesson back (`undo`). Audited first. */
export function answerLesson(home: string, source: Source, r: Remedy, op: LessonOp, alone: boolean, at: Date = new Date()): void {
  const all = load(home); // a damaged document throws here
  const key = keyOf(r.symptom, r.id);
  const l = all[key];
  const now = moment(at);
  const audit = new AuditLog(home);
  const actor = `${source.kind}${source.id === undefined ? "" : `:${source.id}`}`;
  const stop = (why: string): never => {
    audit.append({ actor, action: "repair.lesson.refused", target: r.id, detail: { symptom: r.symptom, op, why } }, { at });
    throw new LessonRefused(why);
  };
  if (source.kind !== "human") stop("only the human answers what ZenArch learned");
  // Taking a promotion back is always possible. What lets more run alone waits until the human resumes.
  const loosens = op === "promote" || (op === "undo" && l?.state === "demoted");
  if (loosens && readHalt(home).halted) stop("everything is stopped: resume first");
  const foreign = r.origin !== undefined;
  const next = op === "promote" ? promote(l, r.steps, now, alone, foreign) : op === "undo" ? undo(l, now) : l !== undefined && proposed(l, r.steps, now, alone, foreign) ? refuse(l, now) : undefined;
  if (next === undefined) return stop(op === "undo" ? "there is nothing to undo" : "nothing is proposed for this repair");
  audit.append({ actor, action: "repair.lesson", target: r.id, detail: { symptom: r.symptom, op } }, { at });
  save(home, put(all, key, next));
}
