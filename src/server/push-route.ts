// /api/push (task P6-007, design docs/design/P6-002-web-app-push.md): the phone opts in to push with its
// browser's subscription endpoint, or out. Only a paired phone may (the phone listener sets who it is); the 127.0.0.1
// cockpit has no phone, so it is refused. `GET /api/push/key` gives the public half of this PC's VAPID key, which the
// phone's browser needs to subscribe. The endpoint is checked (https, a real name, never an address inside the
// network) and kept next to its phone; it never goes back to a browser. The shared write checks apply.
import { setPush } from "../core/phones.ts";
import { checkEndpoint } from "../core/push.ts";
import { ensureVapid } from "../core/push-vapid.ts";
import type { Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { readJsonWrite, reply } from "./write.ts";

export const PUSH_PATH = "/api/push";
export const PUSH_KEY_PATH = "/api/push/key";

export function pushRoute(home: string, now: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    if (url.pathname === PUSH_KEY_PATH) {
      if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 405, { error: "GET only" });
      return reply(res, 200, { key: ensureVapid(home).publicKey });
    }
    if (url.pathname !== PUSH_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const phone = phoneOf.get(req);
    if (phone === undefined) return reply(res, 403, { error: "only a paired phone sets its own push" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    try {
      if (b["off"] === true) return reply(res, 200, { push: setPush(home, phone.id, undefined, now()).push === true });
      const endpoint = checkEndpoint(b["endpoint"]);
      if (endpoint === undefined) return reply(res, 400, { error: "the push address must be an https address of a push service", code: "push-address" });
      return reply(res, 200, { push: setPush(home, phone.id, endpoint, now()).push === true });
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
  };
}
