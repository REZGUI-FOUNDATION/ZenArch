// What came back from the lead session about an unknown fault (P6-101, design docs/design/P6-090-self-repair.md, part 6).
// The answer is untrusted text. Only one small block in it can become a repair: a cause, conditions and steps, all names
// from the core's own lists, judged by the same checker as a shared repair. Its level is never read from the answer. It
// is kept in control/learned-repairs.json and judged again at each reading, so a file changed by hand gains nothing.
// Agents cannot write there (fixed deny case D2). A damaged document holds no repair.
import { z } from "zod";

import { DamagedDocument, readDoc, writeDoc } from "../control.ts";
import type { Evidence, PartState, Symptom } from "./check.ts";
import { AREAS, SYMPTOMS } from "./check.ts";
import { moment } from "./lessons.ts";
import { diagnose } from "./remedies.ts";
import type { Remedy } from "./remedies.ts";
import { checkCore, sharedId } from "./shared.ts";
import type { RepairCore } from "./shared.ts";
import { levelOf } from "./steps-table.ts";
import type { RepairLevel } from "./steps-table.ts";

export const LEARNED_DOC = "learned-repairs";
const MAX_ASKS = 20;
const MAX_REPAIRS = 30;

/**
 * `sent`: the lead has it. `proposed`: its repair waits for the fault and for a yes. `kept`: the human said yes.
 * `declined`: the human said no, and the repair is gone. `text`: words only, nothing that can run. `ended`: the lead
 * stopped without an answer.
 */
export type AskState = "sent" | "proposed" | "kept" | "declined" | "text" | "ended";
const flag = z.boolean().optional();
const core = z.strictObject({
  symptom: z.enum(SYMPTOMS), cause: z.string().max(64), steps: z.array(z.string().max(64)).min(1).max(5),
  when: z.strictObject({ copy: flag, cut: flag, far: flag, silent: flag }).optional(),
});
const schema = z.strictObject({
  v: z.literal(1),
  asks: z.array(z.strictObject({
    task: z.string().regex(/^t-[0-9a-f]{8}$/), part: z.string().refine((p) => (AREAS as readonly string[]).includes(p.split(":", 1)[0]!)), symptom: z.enum(SYMPTOMS),
    evidence: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), at: z.iso.datetime(), lead: z.string(), text: z.string(),
    state: z.enum(["sent", "proposed", "kept", "declined", "text", "ended"]), answer: z.string().nullable(), why: z.string().nullable(), repair: z.string().nullable(),
  })),
  repairs: z.array(z.strictObject({ core, kept: z.boolean(), at: z.iso.datetime() })),
  later: z.record(z.string(), z.iso.datetime()),
});
export type LearnedDoc = z.infer<typeof schema>;
export type Ask = LearnedDoc["asks"][number];

/** Throws when the document is damaged. */
export function loadLearned(home: string): LearnedDoc {
  const d = readDoc(home, LEARNED_DOC);
  if (d === undefined) return { v: 1, asks: [], repairs: [], later: {} };
  const parsed = schema.safeParse(d);
  if (!parsed.success) throw new DamagedDocument(LEARNED_DOC);
  return parsed.data;
}
/** The oldest questions go first; a repair is never dropped silently, so a full list takes no new one (`add`). */
export const saveLearned = (home: string, d: LearnedDoc): void => writeDoc(home, LEARNED_DOC, { ...d, asks: d.asks.slice(-MAX_ASKS) } as LearnedDoc);

const VERSION = moment(new Date()).version;
/** TypeScript's exact optional fields: no key instead of an undefined one. */
const coreOf = (c: LearnedDoc["repairs"][number]["core"]): RepairCore => ({ symptom: c.symptom, cause: c.cause, steps: c.steps, ...(c.when === undefined ? {} : { when: c.when }) });

function remedyFrom(c: RepairCore): Remedy {
  const when = Object.fromEntries(Object.entries(c.when ?? {}).filter((e): e is [string, boolean] => e[1] !== undefined));
  return { id: sharedId(c), symptom: c.symptom, cause: c.cause, ...(Object.keys(when).length === 0 ? {} : { when }), steps: [...c.steps], origin: "local" };
}

export interface LearnedView { id: string; symptom: Symptom; cause: string; steps: string[]; level: RepairLevel; kept: boolean; at: string }

/** Every learned repair that still passes the checker. Never throws. */
function sound(home: string): { remedy: Remedy; kept: boolean; at: string }[] {
  try {
    return loadLearned(home).repairs.filter((r) => checkCore(coreOf(r.core), VERSION).repair !== undefined).map((r) => ({ remedy: remedyFrom(coreOf(r.core)), kept: r.kept, at: r.at }));
  } catch {
    return [];
  }
}
export const learnedRemedies = (home: string): Remedy[] => sound(home).map((r) => r.remedy);
export const learnedView = (home: string): LearnedView[] => sound(home).map(({ remedy: r, kept, at }) => ({ id: r.id, symptom: r.symptom, cause: r.cause, steps: r.steps, level: levelOf(r.steps), kept, at }));

/** The text of each ```json block, line by line: no pattern that a long hostile text could slow down. */
function jsonBlocks(text: string): string[] {
  const out: string[] = [];
  let open: string[] | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (open === undefined) {
      if (line.trim() === "```json") open = [];
    } else if (line.trim() === "```") {
      out.push(open.join("\n"));
      open = undefined;
    } else open.push(line);
  }
  return out;
}

const answerShape = z.strictObject({ cause: core.shape.cause, steps: core.shape.steps, when: core.shape.when });

/**
 * The repair in an answer, or why there is none. The symptom is ours and never the answer's. Each reason is a plain
 * sentence that does not quote the answer. Pure.
 */
export function proposalIn(report: string, fault: { part: string; symptom: Symptom; evidence: Evidence }, known: readonly Remedy[]): { core: RepairCore; remedy: Remedy } | { why: string } {
  const blocks = jsonBlocks(report);
  if (blocks.length === 0) return { why: "the answer holds no repair" };
  if (blocks.length > 1) return { why: "the answer holds more than one repair" };
  let value: unknown;
  try {
    value = JSON.parse(blocks[0]!);
  } catch {
    return { why: "the repair is not JSON" };
  }
  const parsed = answerShape.safeParse(value);
  if (!parsed.success) return { why: "the repair holds something else than a cause, steps and conditions ZenArch knows" };
  const proposed = coreOf({ symptom: fault.symptom, ...parsed.data });
  const checked = checkCore(proposed, VERSION);
  if (checked.repair === undefined) return { why: checked.problems.join("; ") };
  const remedy = remedyFrom(proposed);
  const p = { ...fault, state: "broken" } as PartState;
  if (diagnose(p, [remedy]).length === 0) return { why: "its conditions do not fit this fault" };
  if (diagnose(p, known).some((r) => r.steps.join() === remedy.steps.join())) return { why: "ZenArch knows exactly these steps already, and they did not help" };
  return { core: proposed, remedy };
}

/** Keep a proposed repair; false when the list is full. */
export function addRepair(d: LearnedDoc, c: RepairCore, at: Date): boolean {
  if (d.repairs.length >= MAX_REPAIRS) return false;
  d.repairs.push({ core: c, kept: false, at: at.toISOString() } as LearnedDoc["repairs"][number]);
  return true;
}
export const repairId = (r: LearnedDoc["repairs"][number]): string => sharedId(coreOf(r.core));
