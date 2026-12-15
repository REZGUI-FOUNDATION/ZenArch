// /api/policy/deny (P2-112): read the personal deny list, add an entry or remove one. The token check ran in
// http.ts; a write also passes readJsonWrite (same origin, JSON, 16 KiB). Only this route saves with the
// human source; no plugin, agent or MCP tool reaches it (rule 14).
import { addDeny, readDeny, removeDeny } from "../core/deny-store.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const DENY_PATH = "/api/policy/deny";

export function denyRoute(home: string): Route {
  return async (req, res, url) => {
    if (url.pathname !== DENY_PATH) return false;
    if (req.method === "GET") {
      try {
        return reply(res, 200, { entries: readDeny(home) });
      } catch (e) {
        return reply(res, 500, { error: (e as Error).message });
      }
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    const board = { kind: "human", id: "board" } as const;
    try {
      if (b["op"] === "add") return reply(res, 200, { entries: addDeny(home, board, b["entry"]) });
      if (b["op"] === "remove" && typeof b["index"] === "number" && typeof b["text"] === "string") return reply(res, 200, { entries: removeDeny(home, board, b["index"], b["text"]) });
      return reply(res, 400, { error: "op must be add (with entry) or remove (with index and text)" });
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
  };
}
