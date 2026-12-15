// /api/policy/approvals (P2-114): read the remembered "always allow" approvals and remove one. New approvals
// are made only from a decision card (P2-113). The token check ran in http.ts; a write also passes
// readJsonWrite (same origin, JSON, 16 KiB). Only this route removes with the human source (rule 14).
import { readApprovals, removeApproval } from "../core/approvals-store.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const APPROVALS_PATH = "/api/policy/approvals";

export function approvalsRoute(home: string): Route {
  return async (req, res, url) => {
    if (url.pathname !== APPROVALS_PATH) return false;
    if (req.method === "GET") {
      try {
        return reply(res, 200, { approvals: readApprovals(home) });
      } catch (e) {
        return reply(res, 500, { error: (e as Error).message });
      }
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    if (b["op"] !== "remove" || typeof b["id"] !== "string") return reply(res, 400, { error: "op must be remove, with id" });
    try {
      return reply(res, 200, { approvals: removeApproval(home, { kind: "human", id: "board" }, b["id"]) });
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
  };
}
