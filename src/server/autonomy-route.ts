// /api/autonomy (task P4-037, design docs/design/P4-005-autonomy.md): read the autonomy rules, and replace
// them from the board's screen. The token check ran in http.ts; the write also passes readJsonWrite
// (same origin, JSON, 16 KiB) and must carry `confirm: true`, set only after the board confirmed in the UI.
// Only this route saves with the human source; no plugin, agent or MCP tool reaches it (rule 14).
import { ACTION_KINDS, DEFAULT_DECISION, FLOORS } from "../core/autonomy.ts";
import { readAutonomy, saveAutonomy } from "../core/autonomy-store.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export function autonomyRoute(home: string): Route {
  return async (req, res, url) => {
    if (url.pathname !== "/api/autonomy") return false;
    if (req.method === "GET") {
      try {
        return reply(res, 200, { rules: readAutonomy(home), kinds: ACTION_KINDS, floors: FLOORS, default: DEFAULT_DECISION });
      } catch (e) {
        return reply(res, 500, { error: (e as Error).message });
      }
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    if (b["confirm"] !== true) return reply(res, 400, { error: "confirm the change first" });
    try {
      return reply(res, 200, { rules: saveAutonomy(home, { kind: "human", id: "board" }, b["rules"]) });
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
  };
}
