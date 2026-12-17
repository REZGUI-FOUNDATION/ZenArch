// The open problems (P6-140). GET /api/problems lists them, newest first, with the sentence in English and Arabic, what
// ZenArch does and the one button. POST /api/problems/seen { code, part? } says the person saw one. The same list goes
// out on the live stream as the `problem` event at each change (sse.ts). Codes, counts and times only.
import type { ProblemLog } from "../core/problem-log.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const PROBLEMS_PATH = "/api/problems";
export const PROBLEMS_SEEN_PATH = "/api/problems/seen";

/** The body of the `problem` event and of GET /api/problems. */
export function problemsView(log: ProblemLog): { v: 1; open: ReturnType<ProblemLog["list"]> } {
  return { v: 1, open: log.list() };
}

export function problemsRoute(log: ProblemLog): Route {
  return async (req, res, url) => {
    if (url.pathname === PROBLEMS_PATH) return req.method === "GET" || req.method === "HEAD" ? reply(res, 200, problemsView(log)) : reply(res, 405, { error: "GET only" });
    if (url.pathname !== PROBLEMS_SEEN_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    if (typeof b["code"] !== "string" || (b["part"] !== undefined && typeof b["part"] !== "string")) return reply(res, 400, { error: "code must be text, and part text or absent" });
    return log.seen(b["code"], b["part"]) ? reply(res, 200, { ok: true, ...problemsView(log) }) : reply(res, 404, { error: "no such open problem" });
  };
}
