// GET /api/decisions (P2-002, #177): the permission requests that wait for the human. Read only, behind
// the same token guard as every /api route. Answering is a separate write route (P2-003).
import { listPending } from "../core/decisions.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";

export function decisionsRoute(home: string, now: () => Date = () => new Date()): Route {
  return (_req, res, url) => {
    if (url.pathname !== "/api/decisions") return false;
    send(res, 200, "application/json; charset=utf-8", JSON.stringify({ pending: listPending(home, now()) }));
    return true;
  };
}
