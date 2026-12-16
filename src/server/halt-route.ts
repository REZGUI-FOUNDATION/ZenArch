// The emergency stop routes (P2-051): GET /api/halt reads the state; POST /api/halt stops, POST /api/resume
// resumes. Both writes pass readJsonWrite (token, same origin, JSON) and need `confirm: true` from the
// board's screen. A shell call to /api/resume is deny case D3; halting is open to anyone, it only adds safety.
// A paired phone (P6-018) reads the state and stops, as the human on that phone. It never resumes: the phone
// listener does not take /api/resume, and the state it reads says `resumeOnPc`, so its screen says where to resume.
import { halt, readHalt, resume } from "../core/halt.ts";
import type { Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { readJsonWrite, reply } from "./write.ts";

const BOARD = { kind: "human" as const, id: "board" };

export function haltRoute(home: string, now: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    if (url.pathname !== "/api/halt" && url.pathname !== "/api/resume") return false;
    const phone = phoneOf.get(req);
    const state = () => (phone === undefined ? readHalt(home) : { ...readHalt(home), resumeOnPc: true });
    if (req.method === "GET" && url.pathname === "/api/halt") return reply(res, 200, state());
    if (phone !== undefined && url.pathname === "/api/resume") return reply(res, 403, { error: "resume on the PC" });
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    if (typeof body !== "object" || body === null || (body as Record<string, unknown>)["confirm"] !== true) return reply(res, 400, { error: "confirm first" });
    try {
      if (url.pathname === "/api/halt") return reply(res, 200, { ...halt(home, phone === undefined ? BOARD : { kind: "human", id: `phone:${phone.id}` }, now()), ...state() });
      return reply(res, 200, resume(home, BOARD, now()));
    } catch (e) {
      return reply(res, 500, { error: (e as Error).message });
    }
  };
}
