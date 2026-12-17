// POST /api/restart (P6-133): the human asks ZenArch to start itself again, for the Restart button of the Health
// page. It passes the shared write checks, needs `confirm: true` from the screen, is refused from a paired phone
// (restart on the PC), and is audited before anything happens. The server answers first, then waits for the writes
// still in flight, as the updater does, and then closes and starts again with the same port and token.
import { AuditLog } from "../core/audit.ts";
import type { Activity, Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { readJsonWrite, reply } from "./write.ts";

export const RESTART_PATH = "/api/restart";
/** How long the writes in flight may keep the restart waiting. */
const WAIT_MS = 5000;

export function restartRoute(home: string, activity: Activity, restart: () => void, now: () => Date = () => new Date(), waitMs: number = WAIT_MS): Route {
  /** After the answer is out and its own request closed: until no write is in flight, or the time is up. */
  const later = async (): Promise<void> => {
    for (let waited = 0; activity.inFlight > 0 && waited < waitMs; waited += 50) await new Promise((r) => setTimeout(r, 50));
    restart();
  };
  return async (req, res, url) => {
    if (url.pathname !== RESTART_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    if (phoneOf.has(req)) return reply(res, 403, { error: "restart on the PC" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    if (typeof body !== "object" || body === null || (body as Record<string, unknown>)["confirm"] !== true) return reply(res, 400, { error: "confirm the restart first" });
    try {
      new AuditLog(home).append({ actor: "board", action: "server.restart", target: "zenarch" }, { at: now() });
    } catch {
      return reply(res, 500, { error: "Nothing was done: the audit log cannot take the line. Repair the audit log first." });
    }
    res.once("close", () => void later());
    return reply(res, 200, { ok: true, restarting: true });
  };
}
