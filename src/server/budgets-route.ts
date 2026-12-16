// /api/budgets (task P4-061, design docs/design/P4-006-budgets-secret-check.md): the human reads and sets the
// budget rules from the cockpit. GET lists the rules; POST replaces the list. The token check ran in http.ts;
// the write also passes readJsonWrite (same origin, JSON, 16 KiB) and must carry `confirm: true`, set only after
// the board confirmed in the UI. It saves with the human source and audits the change; no plugin, agent or MCP
// tool reaches it (rule 14), and the phone listener does not serve it.
import { readBudgets, saveBudgets } from "../core/budget-store.ts";
import { METRICS } from "../core/budgets.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const BUDGETS_PATH = "/api/budgets";
const BOARD = { kind: "human" as const, id: "board" };

export function budgetsRoute(home: string, now: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    if (url.pathname !== BUDGETS_PATH) return false;
    if (req.method === "GET" || req.method === "HEAD") {
      try {
        return reply(res, 200, { rules: readBudgets(home), metrics: METRICS });
      } catch {
        return reply(res, 500, { error: "the budget rules cannot be read: the file is damaged" });
      }
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    if (b["confirm"] !== true) return reply(res, 400, { error: "confirm the change first" });
    try {
      return reply(res, 200, { rules: saveBudgets(home, BOARD, b["rules"], now()), metrics: METRICS });
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
  };
}
