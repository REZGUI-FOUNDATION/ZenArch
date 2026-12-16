// An unknown fault and the lead session (P6-101): GET and POST /api/policy/repair/unknown. GET shows each fault with the
// exact text that would go out, the leads the human may choose, and what came back. POST carries one `op`. Under
// /api/policy, so the fixed deny case D3 refuses a shell or web call of an agent; not on the phone listener.
import { UnknownRefused } from "../core/repair/unknown.ts";
import type { UnknownFaults } from "../core/repair/unknown.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const UNKNOWN_PATH = "/api/policy/repair/unknown";
const BOARD = { kind: "human", id: "board" } as const;

export function unknownRoute(help: UnknownFaults, changed: () => void = () => undefined): Route {
  return async (req, res, url) => {
    if (url.pathname !== UNKNOWN_PATH) return false;
    if (req.method === "GET" || req.method === "HEAD") return reply(res, 200, help.view());
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const { op, part, sha256, lead, id } = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    const done = (extra: object = {}) => {
      changed();
      return reply(res, 200, { ok: true, ...extra, unknown: help.view() });
    };
    try {
      if (op === "send") {
        // The hash of the text on the screen: what the human read is what goes out.
        if (typeof part !== "string" || typeof sha256 !== "string" || typeof lead !== "string") return reply(res, 400, { error: "part, sha256 and lead are text" });
        return done({ task: await help.send(BOARD, part, sha256, lead) });
      }
      if (op === "later") {
        if (typeof part !== "string") return reply(res, 400, { error: "part is text" });
        help.later(BOARD, part);
        return done();
      }
      if (op === "forget") {
        if (typeof id !== "string") return reply(res, 400, { error: "id is text" });
        help.forget(BOARD, id);
        return done();
      }
      return reply(res, 400, { error: "op is send, later or forget" });
    } catch (e) {
      if (e instanceof UnknownRefused) return reply(res, 409, { error: `Nothing was done: ${e.message.replace(/\.$/, "")}.`, unknown: help.view() });
      return reply(res, 500, { error: "Nothing was done: the record or the audit log cannot be written." });
    }
  };
}
