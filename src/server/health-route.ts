// The Health page's data (P6-099). GET /api/health is read only: each part of ZenArch with its state, the last
// incidents, what waits for a yes, and the repair setting. The same object goes out on the live stream as `health`.
// The two writes sit under /api/policy on purpose, as the setting does: the fixed deny case D3 then refuses a shell or
// web call of an agent to them. They are not on the phone listener. Both pass the shared write checks, act as the
// human, and are audited with the part and the remedy only, before anything runs.
import { AuditLog } from "../core/audit.ts";
import type { PartState } from "../core/repair/check.ts";
import type { PartView, RepairEngine } from "../core/repair/engine.ts";
import type { IncidentHistory, ShownIncident } from "../core/repair/history.ts";
import { outsideAlone } from "../core/repair/levels.ts";
import type { RepairLevel } from "../core/repair/levels.ts";
import { readRepairOutside } from "../core/repair/setting.ts";
import type { RepairOutside } from "../core/repair/setting.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const HEALTH_PATH = "/api/health";
export const REPAIR_ANSWER_PATH = "/api/policy/repair/answer";
export const REPAIR_RETRY_PATH = "/api/policy/repair/retry";
const BOARD = { kind: "human", id: "board" } as const;

export interface WaitingRepair extends Pick<PartState, "part" | "symptom" | "evidence" | "since"> {
  remedy: string;
  cause: string;
  level: RepairLevel;
}
export interface HealthView {
  v: 1;
  /** The worst state of all parts; `unknown` before the first round ended. */
  state: "ok" | "weak" | "broken" | "unknown";
  parts: PartView[];
  waiting: WaitingRepair[];
  incidents: ShownIncident[];
  setting: { repairOutside: RepairOutside; aloneNow: boolean };
}

export function healthView(home: string, engine: RepairEngine, history: IncidentHistory): HealthView {
  const parts = engine.state();
  const state = parts.length === 0 ? "unknown" : parts.some((p) => p.state === "broken") ? "broken" : parts.some((p) => p.state === "weak") ? "weak" : "ok";
  const waiting = parts.flatMap((p) => (p.waits === undefined ? [] : [{ part: p.part, ...(p.symptom === undefined ? {} : { symptom: p.symptom }), evidence: p.evidence, since: p.since, ...p.waits }]));
  return { v: 1, state, parts, waiting, incidents: history.recent(), setting: { repairOutside: readRepairOutside(home), aloneNow: outsideAlone(home) } };
}

export function healthRoute(home: string, engine: RepairEngine, history: IncidentHistory, now: () => Date = () => new Date()): Route {
  const view = () => healthView(home, engine, history);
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
    if (at !== REPAIR_ANSWER_PATH && at !== REPAIR_RETRY_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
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
