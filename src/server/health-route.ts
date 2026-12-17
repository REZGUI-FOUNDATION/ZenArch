// The Health page's data (P6-099). GET /api/health is read only: each part of ZenArch with its state, the last
// incidents, what waits for a yes, and the repair setting. The same object goes out on the live stream as `health`.
// The writes sit under /api/policy on purpose, as the setting does: the fixed deny case D3 then refuses a shell or
// web call of an agent to them. They are not on the phone listener. All pass the shared write checks, act as the
// human, and are audited with the part and the remedy only, before anything runs.
import { AuditLog } from "../core/audit.ts";
import type { PartState } from "../core/repair/check.ts";
import type { PartView, RepairEngine } from "../core/repair/engine.ts";
import type { IncidentHistory, ShownIncident } from "../core/repair/history.ts";
import { answerLesson, LessonRefused, lessonsView } from "../core/repair/lessons.ts";
import type { LessonOp, LessonView } from "../core/repair/lessons.ts";
import { SharedRefused } from "../core/repair/shared-load.ts";
import type { SharedRepairs, SharedView } from "../core/repair/shared-load.ts";
import type { Origin } from "../core/repair/remedies.ts";
import { outsideAlone } from "../core/repair/levels.ts";
import type { RepairLevel } from "../core/repair/levels.ts";
import { readRepairOutside } from "../core/repair/setting.ts";
import type { RepairOutside } from "../core/repair/setting.ts";
import type { AutoShare } from "../core/repair/share-gh.ts";
import type { UnknownFaults, UnknownView } from "../core/repair/unknown.ts";
import { markWarningSeen, readSeen, warningsFrom } from "../core/repair/warnings.ts";
import type { RepairWarning } from "../core/repair/warnings.ts";
import type { Route } from "./http.ts";
import { shareView } from "./share-route.ts";
import type { ShareView } from "./share-route.ts";
import { readJsonWrite, reply } from "./write.ts";

export const HEALTH_PATH = "/api/health";
export const REPAIR_ANSWER_PATH = "/api/policy/repair/answer";
export const REPAIR_RETRY_PATH = "/api/policy/repair/retry";
/** Check every part now and repair what the levels allow, as a round does (P6-133, `zenarch repair --yes`). */
export const REPAIR_RUN_PATH = "/api/policy/repair/run";
/** What ZenArch learned (P6-100): answer a proposed promotion, or undo a lesson. */
export const REPAIR_LESSON_PATH = "/api/policy/repair/lesson";
/** Turn one shared repair, or all of them, on or off (P6-102). */
export const REPAIR_SHARED_PATH = "/api/policy/repair/shared";
/** The human saw an early warning (P6-110). */
export const REPAIR_WARNING_PATH = "/api/policy/repair/warning";
const LESSON_OPS: readonly unknown[] = ["promote", "refuse", "undo"] satisfies LessonOp[];
const BOARD = { kind: "human", id: "board" } as const;

export interface WaitingRepair extends Pick<PartState, "part" | "symptom" | "evidence" | "since"> {
  remedy: string;
  cause: string;
  level: RepairLevel;
  origin: "core" | Origin;
}
export interface HealthView {
  v: 1;
  /** The worst state of all parts; `unknown` before the first round ended. */
  state: "ok" | "weak" | "broken" | "unknown";
  parts: PartView[];
  waiting: WaitingRepair[];
  incidents: ShownIncident[];
  /** The same fault three times or more in the last days, also when each repair worked (P6-110). */
  warnings: RepairWarning[];
  lessons: LessonView[];
  shared: SharedView;
  /** "Help develop ZenArch" (P6-107): the same object as GET /api/policy/share. */
  share?: ShareView;
  /** Faults ZenArch has no answer to, and what a lead said (P6-101): the same object as GET /api/policy/repair/unknown. */
  unknown?: UnknownView;
  setting: { repairOutside: RepairOutside; aloneNow: boolean };
}

export function healthView(home: string, engine: RepairEngine, history: IncidentHistory, shared: SharedRepairs, now: Date = new Date(), auto?: AutoShare, help?: UnknownFaults): HealthView {
  const parts = engine.state();
  const state = parts.length === 0 ? "unknown" : parts.some((p) => p.state === "broken") ? "broken" : parts.some((p) => p.state === "weak") ? "weak" : "ok";
  const waiting = parts.flatMap((p) => (p.waits === undefined ? [] : [{ part: p.part, ...(p.symptom === undefined ? {} : { symptom: p.symptom }), evidence: p.evidence, since: p.since, ...p.waits }]));
  const aloneNow = outsideAlone(home);
  return { v: 1, state, parts, waiting, incidents: history.recent(), warnings: warningsFrom(history.recent(Infinity), parts, readSeen(home)), lessons: lessonsView(home, engine.remedies, aloneNow, now), shared: shared.view(), ...(auto === undefined ? {} : { share: shareView(home, engine, auto, now) }), ...(help === undefined ? {} : { unknown: help.view() }), setting: { repairOutside: readRepairOutside(home), aloneNow } };
}

export function healthRoute(home: string, engine: RepairEngine, history: IncidentHistory, shared: SharedRepairs, now: () => Date = () => new Date(), changed: () => void = () => undefined, auto?: AutoShare, help?: UnknownFaults): Route {
  const view = () => healthView(home, engine, history, shared, now(), auto, help);
  /** False when the line could not be written: then nothing runs, except for the audit log itself, whose repair has its own line. */
  const audited = (action: string, part: string, detail?: object): boolean => {
    try {
      new AuditLog(home).append({ actor: "board", action, target: part, ...(detail === undefined ? {} : { detail }) }, { at: now() });
      return true;
    } catch {
      return part === "audit";
    }
  };
  const unwritten = { error: "Nothing was done: the audit log cannot take the line. Repair the audit log first." };
  return async (req, res, url) => {
    const at = url.pathname;
    if (at === HEALTH_PATH) return req.method === "GET" || req.method === "HEAD" ? reply(res, 200, view()) : reply(res, 405, { error: "GET only" });
    if (at !== REPAIR_ANSWER_PATH && at !== REPAIR_RETRY_PATH && at !== REPAIR_RUN_PATH && at !== REPAIR_LESSON_PATH && at !== REPAIR_SHARED_PATH && at !== REPAIR_WARNING_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    if (at === REPAIR_SHARED_PATH) {
      const { on, id } = b;
      if (typeof on !== "boolean" || (id !== undefined && typeof id !== "string")) return reply(res, 400, { error: "on must be true or false, and id a text or absent for all" });
      if (on && b["confirm"] !== true) return reply(res, 400, { error: "confirm the change first" });
      try {
        shared.turn(on, id, BOARD, now());
      } catch (e) {
        if (e instanceof SharedRefused) return reply(res, 409, { error: `Nothing was changed: ${e.message}.`, health: view() });
        return reply(res, 500, { error: "Nothing was changed: the switch or the audit log cannot be written." });
      }
      changed();
      return reply(res, 200, { ok: true, health: view() });
    }
    if (at === REPAIR_WARNING_PATH) {
      const w = view().warnings.find((x) => x.part === b["part"] && x.symptom === b["symptom"] && x.cause === b["cause"]);
      if (w === undefined) return reply(res, 404, { error: "no such warning" });
      try {
        markWarningSeen(home, BOARD, w, now());
      } catch {
        return reply(res, 500, { error: "Nothing was changed: the record or the audit log cannot be written." });
      }
      changed();
      return reply(res, 200, { ok: true, health: view() });
    }
    if (at === REPAIR_LESSON_PATH) {
      const r = engine.remedies.find((x) => x.symptom === b["symptom"] && x.id === b["remedy"]);
      if (r === undefined) return reply(res, 404, { error: "no such repair" });
      if (!LESSON_OPS.includes(b["op"])) return reply(res, 400, { error: "op must be promote, refuse or undo" });
      // A promotion lets ZenArch act without a question later, so the human confirms it on screen first.
      if (b["op"] === "promote" && b["confirm"] !== true) return reply(res, 400, { error: "confirm the change first" });
      try {
        answerLesson(home, BOARD, r, b["op"] as LessonOp, outsideAlone(home), now());
      } catch (e) {
        if (e instanceof LessonRefused) return reply(res, 409, { error: `Nothing was changed: ${e.message}.`, health: view() });
        return reply(res, 500, { error: "Nothing was changed: the lessons or the audit log cannot be written." });
      }
      changed();
      return reply(res, 200, { ok: true, health: view() });
    }
    if (at === REPAIR_RUN_PATH) {
      if (b["confirm"] !== true) return reply(res, 400, { error: "confirm the repair first" });
      if (!audited("repair.run-all", "all")) return reply(res, 500, unwritten);
      await engine.round(); // the same levels, limits and records as the round at its own pace: a question stays a question
      return reply(res, 200, { ok: true, health: view() });
    }
    const part = engine.state().find((p) => p.part === b["part"]);
    if (part === undefined) return reply(res, 404, { error: "no such part" });
    if (at === REPAIR_RETRY_PATH) {
      if (!audited("repair.retry", part.part)) return reply(res, 500, unwritten);
      await engine.retry(part.part, BOARD);
      return reply(res, 200, { ok: true, health: view() });
    }
    const { remedy, yes } = b;
    if (typeof remedy !== "string" || typeof yes !== "boolean") return reply(res, 400, { error: "remedy must be text and yes must be true or false" });
    const gone = () => reply(res, 409, { error: "Nothing was done: this repair does not wait any more.", health: view() });
    if (part.waits?.remedy !== remedy) return gone();
    if (!audited("repair.answer", part.part, { remedy, yes })) return reply(res, 500, unwritten);
    const result = await engine.answer(part.part, remedy, yes, BOARD);
    return result === false ? gone() : reply(res, 200, { ok: true, result, health: view() });
  };
}
