// POST /api/sessions/forget (task P4-050): forget one session from the board's screen. The token check ran in
// http.ts; readJsonWrite checks same origin, JSON and size; the body must carry `confirm: true`, set only after
// the board confirmed in the UI. No plugin, agent or MCP tool reaches this route (rule 14).
import { isValidSessionId } from "../core/chat.ts";
import { forgetSession } from "../core/forget.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const FORGET_PATH = "/api/sessions/forget";

export function forgetRoute(home: string): Route {
  return async (req, res, url) => {
    if (url.pathname !== FORGET_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    if (!isValidSessionId(b["session"])) return reply(res, 400, { error: "invalid session" });
    if (b["confirm"] !== true) return reply(res, 400, { error: "confirm the forget first" });
    return reply(res, 200, forgetSession(home, b["session"]));
  };
}
