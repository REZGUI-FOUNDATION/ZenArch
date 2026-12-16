// The capture sort routes (task P6-071, design docs/design/P6-061-capture.md, "Sorting"). POST
// /api/captures/sort { id, project } puts a capture in a project, moves it, or takes it out (project null);
// a paired phone may sort too, as the human on that phone. GET /api/captures/rules lists the host name rules;
// POST /api/captures/rules { domain, project } adds or replaces one and POST /api/captures/rules/remove
// { domain } removes one, from the PC only. Every write passes the shared write checks and is audited.
import { addCaptureRule, listCaptureRules, removeCaptureRule, SortRefused, sortCapture } from "../core/capture-sort.ts";
import type { Source } from "../core/control.ts";
import type { Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { readJsonWrite, reply } from "./write.ts";

export const SORT_PATH = "/api/captures/sort";
export const RULES_PATH = "/api/captures/rules";
export const RULES_REMOVE_PATH = "/api/captures/rules/remove";
const PATHS = new Set([SORT_PATH, RULES_PATH, RULES_REMOVE_PATH]);

export function captureSortRoute(home: string, clock: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    if (!PATHS.has(url.pathname)) return false;
    const phone = phoneOf.get(req);
    if (url.pathname !== SORT_PATH && phone !== undefined) return reply(res, 403, { error: "capture rules are changed on the PC" });
    if (url.pathname === RULES_PATH && req.method === "GET") {
      try {
        return reply(res, 200, { rules: listCaptureRules(home) });
      } catch (e) {
        return reply(res, 500, { error: (e as Error).message });
      }
    }
    if (req.method !== "POST") return reply(res, 405, { error: url.pathname === RULES_PATH ? "GET or POST only" : "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    if (typeof body !== "object" || body === null) return reply(res, 400, { error: "a JSON object" });
    const b = body as Record<string, unknown>;
    const source: Source = phone === undefined ? { kind: "human" } : { kind: "human", id: `phone:${phone.id}` };
    try {
      if (url.pathname === SORT_PATH) return reply(res, 200, { capture: sortCapture(home, source, b["id"], b["project"], clock()) });
      if (url.pathname === RULES_PATH) return reply(res, 200, { rules: addCaptureRule(home, source, b["domain"], b["project"], clock()) });
      return reply(res, 200, { rules: removeCaptureRule(home, source, b["domain"], clock()) });
    } catch (e) {
      if (e instanceof SortRefused) return reply(res, e.status, { error: e.message, ...(e.code === undefined ? {} : { code: e.code }) });
      throw e;
    }
  };
}
