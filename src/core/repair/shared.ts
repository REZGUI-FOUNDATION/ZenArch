// The shared repair file (P6-102, design docs/design/P6-091-shared-learning.md): how a repair learned on one PC travels
// to the others. It is data, never code: names from the core's own lists, booleans and counts. `checkShared` is the one
// judge, for the loader, the maker and the CI script. What a person could hide in a file is closed off here: the id is
// computed from the content, the text must be exactly what `fileText` writes, and the two free lines allow plain words
// only (no digit, slash, dot inside a word, address or long token).
import { createHash } from "node:crypto";
import { z } from "zod";

import { redact } from "../../sensors/secrets.mjs";
import { AREAS, SYMPTOMS } from "./check.ts";
import type { Area, Symptom } from "./check.ts";
import { fresh } from "./learning.ts";
import type { Lesson, Now } from "./learning.ts";
import { REMEDIES } from "./remedies.ts";
import type { Remedy } from "./remedies.ts";
import { levelOf, STEPS } from "./steps-table.ts";

export const MAX_SHARED_BYTES = 4096;
/** Successes measured on this PC before a repair may be offered to others. */
export const SHARE_AFTER = 5;
/** A lesson keeps its newest 20 results, so no honest file counts more. */
const MAX_COUNT = 20;

export const CAUSES: ReadonlySet<string> = new Set(REMEDIES.map((r) => r.cause));
/** The part each symptom belongs to; a check that could not look belongs to none. */
export const PART_OF: Readonly<Partial<Record<Symptom, Area>>> = Object.freeze({
  "disk-low": "disk", "disk-full": "disk", "audit-tail-damaged": "audit", "audit-clock-back": "audit", "document-damaged": "control", "index-unreadable": "index",
  "sensors-missing": "sensors", "sensors-partial": "sensors", "sensors-moved": "sensors", "sensors-other-copy": "sensors", "sensors-silent": "sensors", "settings-unreadable": "sensors", "plugin-stopped": "plugin", "adapter-silent": "adapter", "model-none": "model",
});
const areaOfStep = (step: string): string => (step.startsWith("document.") ? "control" : step.split(".", 1)[0]!);
const sharable = (step: string): boolean => levelOf([step]) <= 2 && STEPS[step]!.asks !== true && step !== "document.safe";
/** The steps a repair that is not the core's own may use for this part. Pure. */
export const stepsFor = (area: string): string[] => Object.keys(STEPS).filter((s) => areaOfStep(s) === area && sharable(s));

const line = z.string().min(3).max(200);
const count = z.number().int().min(0).max(MAX_COUNT);
const flag = z.boolean().optional();
const schema = z.strictObject({
  v: z.literal(1),
  id: z.string(),
  part: z.enum(AREAS),
  version: z.string().regex(/^(0\.\d{1,3}|[1-9]\d{0,2})$/),
  symptom: z.enum(SYMPTOMS),
  cause: z.string().refine((c) => CAUSES.has(c), "not a cause ZenArch knows"),
  when: z.strictObject({ copy: flag, cut: flag, far: flag, silent: flag }).optional(),
  steps: z.array(z.string().refine((s) => Object.hasOwn(STEPS, s), "not a step ZenArch knows")).min(1).max(5),
  check: z.enum(AREAS),
  rollback: z.literal("undo-steps"),
  counts: z.strictObject({ tries: count, successes: count, rollbacks: count }),
  os: z.enum(["windows", "macos", "linux"]),
  node: z.number().int().min(24).max(99),
  title: line,
  reason: line,
});
export type SharedRepair = z.infer<typeof schema>;

/** The same repair has the same id on every PC, so the id says nothing about who made it. Pure. */
export function sharedId(r: Pick<SharedRepair, "symptom" | "cause" | "steps"> & { when?: SharedRepair["when"] }): string {
  const when = Object.entries(r.when ?? {}).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b));
  return `${r.symptom}-${createHash("sha256").update(JSON.stringify([r.cause, when, r.steps])).digest("hex").slice(0, 8)}`;
}

/** The exact text of the file: one order of the fields, two spaces, a newline at the end. Pure. */
export function fileText(r: SharedRepair): string {
  const w = r.when;
  const when = w === undefined ? {} : { when: { ...(w.copy === undefined ? {} : { copy: w.copy }), ...(w.cut === undefined ? {} : { cut: w.cut }), ...(w.far === undefined ? {} : { far: w.far }), ...(w.silent === undefined ? {} : { silent: w.silent }) } };
  const { tries, successes, rollbacks } = r.counts;
  const ordered = { v: r.v, id: r.id, part: r.part, version: r.version, symptom: r.symptom, cause: r.cause, ...when, steps: r.steps, check: r.check, rollback: r.rollback, counts: { tries, successes, rollbacks }, os: r.os, node: r.node, title: r.title, reason: r.reason };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/** Why a free line cannot be in a public file, or undefined. Plain English words and a little punctuation. Pure. */
export function lineProblem(text: string): string | undefined {
  if (text.length > 200) return "is longer than 200 characters";
  if (!/^[A-Za-z][A-Za-z ,.()'-]*$/.test(text) || text !== text.trim()) return "holds something else than plain English words (no digits, slashes, addresses or symbols)";
  if (/\.(?=\S)/.test(text)) return "holds a dot inside a word, as in an address or a file name";
  if (text.split(/[ ,.()-]+/).some((w) => w.length > 24)) return "holds a word that is too long to be a word";
  return redact(text).text === text ? undefined : "holds something that looks like a secret";
}

export type Checked = { repair: SharedRepair; problems?: undefined } | { repair?: undefined; problems: string[] };

/**
 * Is this text a shared repair ZenArch may ship or load? `at` is the place of the file under `repairs/`. Each problem
 * is a plain sentence that never quotes the file. Pure.
 */
export function checkShared(text: string, at?: string): Checked {
  if (Buffer.byteLength(text) > MAX_SHARED_BYTES) return { problems: [`the file is larger than ${MAX_SHARED_BYTES} bytes`] };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { problems: ["the file is not JSON"] };
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) return { problems: [...new Set(parsed.error.issues.map((i) => `${i.path.length === 0 ? "the file" : `the field ${String(i.path[0])}`} is not as the schema says (${i.code})`))] };
  const r = parsed.data;
  const problems: string[] = [];
  const say = (bad: boolean, why: string): void => void (bad && problems.push(why));
  say(levelOf(r.steps) > 2, "a shared repair stays at level 2 or below: nothing outside ZenArch's own folder");
  say(r.steps.some((s) => STEPS[s]!.asks === true), "a step that always asks is never shared");
  say(r.steps.includes("document.safe"), "a policy document is repaired by the core only");
  say(PART_OF[r.symptom] !== r.part || r.check !== r.part, "the part, the check and the symptom do not belong together");
  say(r.steps.some((s) => areaOfStep(s) !== r.part), "a step belongs to another part");
  say(r.id !== sharedId(r), "the id does not match the content");
  say(r.counts.successes < SHARE_AFTER, `fewer than ${SHARE_AFTER} successes`);
  say(r.counts.tries !== r.counts.successes + r.counts.rollbacks, "the counts do not add up");
  for (const field of ["title", "reason"] as const) {
    const bad = lineProblem(r[field]);
    if (bad !== undefined) problems.push(`the ${field} ${bad}`);
  }
  // A checkout on Windows may turn the line ends; nothing else may differ, so nothing hides in spaces or double fields.
  say(text.replace(/\r\n/g, "\n") !== fileText(r), "the file is not written exactly as ZenArch writes it");
  say(at !== undefined && at !== `${r.part}/${r.id}.json`, "the file is not at its own place, repairs/<part>/<id>.json");
  return problems.length === 0 ? { repair: r } : { problems };
}

/** The remedy the engine may try. It is marked, and everything marked starts as "asks". Pure. */
export function remedyOf(r: SharedRepair): Remedy {
  const when = Object.fromEntries(Object.entries(r.when ?? {}).filter((e): e is [string, boolean] => e[1] !== undefined));
  return { id: r.id, symptom: r.symptom, cause: r.cause, ...(Object.keys(when).length === 0 ? {} : { when }), steps: [...r.steps], origin: "community", record: { tries: r.counts.tries, successes: r.counts.successes } };
}

export interface Platform { os: SharedRepair["os"]; node: number }
export const platform = (): Platform => ({ os: process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux", node: Number(process.versions.node.split(".")[0]) });

const words = (code: string): string => code.replace(/[.-]/g, " ");

/** What a repair is: everything else in the file is counted or computed. */
export type RepairCore = Pick<SharedRepair, "symptom" | "cause" | "steps"> & { when?: SharedRepair["when"] };

function draft(core: RepairCore, counts: SharedRepair["counts"], version: string, on: Platform, edit: { title?: string; reason?: string } = {}) {
  const part = PART_OF[core.symptom] as Area;
  const title = `Repair for ${words(core.symptom)}`;
  const reason = `The cause is ${words(core.cause)}. The steps are ${core.steps.map(words).join(", then ")}. The check confirmed each success.`;
  const made = {
    v: 1, id: sharedId(core), part, version, symptom: core.symptom, cause: core.cause, ...(core.when === undefined ? {} : { when: core.when }), steps: core.steps,
    check: part, rollback: "undo-steps", counts, os: on.os, node: on.node, title: edit.title ?? title, reason: edit.reason ?? reason,
  } as SharedRepair;
  // Judged first as raw data, so a field the schema does not know stops it; then written in the one fixed way.
  const raw = schema.safeParse(made);
  return { made, edited: made.title !== title || made.reason !== reason, text: raw.success ? fileText(raw.data) : undefined };
}

/**
 * The same judge for a repair that did nothing yet (P6-101): could it ever become a shared file? Its counts are the
 * fewest it would need. Pure.
 */
export function checkCore(core: RepairCore, version: string, on: Platform = platform()): Checked {
  const { text } = draft(core, { tries: SHARE_AFTER, successes: SHARE_AFTER, rollbacks: 0 }, version, on);
  return text === undefined ? { problems: ["it names something ZenArch does not know"] } : checkShared(text);
}

/**
 * The exact file for a repair this PC learned, or why there is none. It takes the codes of the remedy and counts from
 * the lesson; the remedy's own id, its part and every time stay here. The result passes `checkShared` or is not given.
 */
export function makeShared(remedy: Remedy, lesson: Lesson, now: Now, on: Platform, edit: { title?: string; reason?: string } = {}): { id: string; path: string; text: string; repair: SharedRepair; edited: boolean } | { problems: string[] } {
  if (lesson.state === "demoted" || lesson.steps.join() !== remedy.steps.join()) return { problems: ["this repair did not earn it"] };
  const results = fresh(lesson, now);
  const successes = results.filter((o) => o.ok).length;
  if (results.at(-1)?.ok !== true) return { problems: ["the last result was not a success"] };
  const core = { symptom: remedy.symptom, cause: remedy.cause, steps: remedy.steps, ...(remedy.when === undefined ? {} : { when: remedy.when as SharedRepair["when"] }) };
  const { made, edited, text } = draft(core, { tries: results.length, successes, rollbacks: results.length - successes }, now.version, on, edit);
  if (text === undefined) return { problems: ["this repair holds something that cannot be shared"] };
  const checked = checkShared(text);
  if (checked.repair === undefined) return { problems: checked.problems };
  return { id: made.id, path: `repairs/${made.part}/${made.id}.json`, text, repair: checked.repair, edited };
}
