// Plain words for what the checks and the repairs say in codes (P6-109). Pure. A code this version does not know is
// shown as it is: never hidden, never guessed.
import { span } from "./format.ts";
import { healthEn } from "./i18n-health.ts";
import type { Key, T } from "./i18n.ts";
import { repairEn } from "./i18n-repair.ts";
import type { Evidence, Health, Incident, Lesson, Part, Waiting } from "./health.ts";
import { stepsOf } from "./health.ts";
import type { Kind } from "./rows.ts";

const known = (key: string): key is Key => key in repairEn || key in healthEn;
/** The word of a code, or undefined. */
const word = (t: T, group: string, code: string | null | undefined): string | undefined => (known(`repair.${group}.${code}`) ? t(`repair.${group}.${code}` as Key) : undefined);

const NAMES: Record<string, string> = { paperclip: "Paperclip", openclaw: "OpenClaw" };

/** `control:budgets` is "Settings file: budgets". */
export function partName(part: string, t: T): string {
  const at = part.indexOf(":");
  if (at < 0) return word(t, "part", part) ?? part;
  const name = part.slice(at + 1);
  const key = `repair.part.${part.slice(0, at)}One`;
  return known(key) ? t(key, { name: NAMES[name] ?? name }) : part;
}

export const faultText = (symptom: string | null | undefined, t: T): string => word(t, "fault", symptom) ?? symptom ?? "";
export const causeText = (cause: string, t: T): string => word(t, "cause", cause) ?? cause;

/** What the check saw, as short facts. Only what helps a person; the rest stays in the journal. */
export function evidenceText(part: string, e: Evidence, t: T): string[] {
  const n = (key: string): number | undefined => (typeof e[key] === "number" ? e[key] : undefined);
  const out: string[] = [];
  const say = (key: Key, vars?: Record<string, string | number>): void => void out.push(t(key, vars));
  const area = part.split(":", 1)[0];
  if (area === "disk" && n("freeMb") !== undefined) say("repair.seen.free", { size: `\u2066${n("freeMb")! < 1024 ? `${n("freeMb")} MB` : `${(n("freeMb")! / 1024).toFixed(1)} GB`}\u2069` });
  if (area === "audit" && n("aheadSeconds") !== undefined) say("repair.seen.ahead", { n: n("aheadSeconds")! });
  if (area === "audit" && typeof e["file"] === "string") say("repair.seen.file", { name: e["file"] });
  if (area === "control") {
    if (n("documents") !== undefined) say("repair.seen.documents", { n: n("documents")! });
    if (e["how"] === "not-json") say("repair.seen.notJson");
    if (e["how"] === "wrong-shape") say("repair.seen.wrongShape");
    if (e["copy"] === false) say("repair.seen.noCopy");
    if (e["copy"] === true) (n("copyHours") ?? 0) < 1 ? say("repair.seen.copyNew") : say("repair.seen.copy", { n: n("copyHours")! });
  }
  if (area === "index") {
    if (e["built"] === false) say("repair.seen.notBuilt");
    if (n("sizeMb") !== undefined) say("repair.seen.size", { n: n("sizeMb")! });
    if (n("sqlite") !== undefined) say("repair.seen.code", { n: n("sqlite")! });
  }
  if (area === "sensors") {
    const minutes = n("lastEventMinutes") ?? -1;
    if (e["entries"] === "none" && e["accepted"] !== "yes" && e["accepted"] !== "changed" && minutes < 0) say("repair.seen.notInstalled");
    else {
      if ((n("missing") ?? 0) > 0) say("repair.seen.missing", { n: n("missing")!, all: n("expected") ?? 0 });
      if (minutes >= 0) say("repair.seen.event", { n: span(minutes, t) });
      else say("repair.seen.noEvent");
    }
  }
  if (area === "plugin" && (n("restarts") ?? 0) > 0) say("repair.seen.restarts", { n: n("restarts")! });
  if (area === "adapter") {
    if (e["answeredBefore"] === false) say("repair.seen.neverAnswered");
    else if ((n("failedPolls") ?? 0) > 0) say("repair.seen.failed", { n: n("failedPolls")! });
  }
  if (out.length === 0 && e["code"] !== undefined) say("repair.seen.code", { n: String(e["code"]) });
  return out;
}

/** What the human can do by hand, when no repair waits and none runs. */
export function tipText(p: Part, t: T): string | undefined {
  if (p.state === "ok" || p.repair === "waiting") return undefined;
  if (p.symptom === "document-damaged" && p.evidence["copy"] !== false) return undefined;
  return word(t, "tip", p.symptom);
}

/** One sentence: what this repair does. A community repair is told by its steps. */
export function willText(remedy: string, h: Health, t: T): string {
  const own = word(t, "do", remedy);
  if (own !== undefined) return own;
  const steps = stepsOf(h, remedy);
  return steps === undefined ? t("health.waits.unknown", { id: remedy }) : willSteps(steps, t);
}
/** The same sentence from the steps alone. */
export const willSteps = (steps: readonly string[], t: T): string => t("health.waits.steps", { steps: steps.map((s) => word(t, "will", s) ?? s).join(t("health.waits.then")) });

export const originText = (w: Pick<Waiting, "origin">, t: T): string | undefined => (w.origin === "core" ? undefined : t(`health.waits.${w.origin}`));
export const stepText = (step: string, t: T): string => word(t, "step", step) ?? step;
export const stateText = (state: "ok" | "weak" | "broken", t: T): string => t(`health.state.${state}`);

export const resultWord = (result: string, t: T): string => word(t, "result", result) ?? result;

const RESULT_KIND: Record<Incident["result"], Kind | "done"> = { started: "working", repaired: "done", "rolled-back": "stuck", "rollback-failed": "stuck", asked: "needs", declined: "idle", refused: "idle", "set-aside": "stuck", told: "idle" };
/** How a try ended, with its shape. */
export function resultOf(i: Incident, t: T): { kind: Kind | "done"; word: string } {
  return i.interrupted ? { kind: "stuck", word: t("repair.result.interrupted") } : { kind: RESULT_KIND[i.result] ?? "idle", word: word(t, "result", i.result) ?? i.result };
}

/** Why it ended so, when that needs a sentence. */
export function whyText(i: Incident, t: T): string | undefined {
  if (i.interrupted) return t("repair.why.cut");
  if (i.result === "rollback-failed") return t("repair.why.rollback");
  if (i.result !== "refused" && i.result !== "set-aside") return undefined;
  return word(t, "why", i.rule) ?? (i.rule === null ? undefined : t("repair.why.rule", { rule: i.rule }));
}

/** The evidence of a lesson: how often it worked, and what the newest results say. */
export const lessonText = (l: Lesson, t: T): string =>
  l.failuresInARow > 0 ? t("health.lessons.failed", { n: l.successes, all: l.tries, row: l.failuresInARow }) : t("health.lessons.worked", { n: l.successes, all: l.tries, row: l.successesInARow });

/** Put back by hand only: the core asks each time, in godmode too (src/core/repair/steps-table.ts). */
const ALWAYS_ASKS: readonly string[] = ["document-restore", "sensors-install"];
/** Does this repair ask now, or run alone? In words. */
export function askText(l: Lesson, aloneNow: boolean, t: T): string {
  if (l.state !== "none") return t(`health.lessons.state.${l.state}`);
  if (l.origin !== "core" || ALWAYS_ASKS.includes(l.remedy)) return t("health.lessons.state.asks");
  return t(l.level < 3 ? "health.lessons.state.alone" : aloneNow ? "health.lessons.state.setting" : "health.lessons.state.asks");
}

export const kindOfState = (p: Pick<Part, "state" | "repair">): Kind => (p.repair === "waiting" ? "needs" : p.state === "ok" ? "working" : "stuck");
