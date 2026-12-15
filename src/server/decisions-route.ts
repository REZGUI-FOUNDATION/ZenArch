// The decision routes (#177). GET /api/decisions (P2-002): the permission requests that wait for the human,
// read only. POST /api/decisions/answer (P2-003): allow or deny one of them, through the shared write
// checks (token, same origin, JSON, 16 KiB). The body names a pending request id, never a file path.
import { listPending, MAX_MESSAGE, writeAnswer } from "../core/decisions.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const ANSWER_PATH = "/api/decisions/answer";

const STATUS = { ok: 200, unknown: 404, expired: 410, answered: 409 } as const;

export function decisionsRoute(home: string, now: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    if (url.pathname === "/api/decisions") {
      send(res, 200, "application/json; charset=utf-8", JSON.stringify({ pending: listPending(home, now()) }));
      return true;
    }
    if (url.pathname !== ANSWER_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = (typeof body === "object" && body !== null ? body : {}) as { id?: unknown; behavior?: unknown; message?: unknown };
    if (typeof b.id !== "string") return reply(res, 400, { error: "invalid id" });
    if (b.behavior !== "allow" && b.behavior !== "deny") return reply(res, 400, { error: "behavior must be allow or deny" });
    if (b.message !== undefined && (typeof b.message !== "string" || b.message.length > MAX_MESSAGE)) return reply(res, 400, { error: `message must be text up to ${MAX_MESSAGE} characters` });
    const result = writeAnswer(home, b.id, b.behavior, b.message, now());
    return reply(res, STATUS[result], result === "ok" ? { ok: true } : { error: result });
  };
}
