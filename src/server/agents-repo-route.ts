// GET /api/agents-repo (P5-054) gives what the plugin read of the shared agents repos; POST /api/agents-repo/refresh
// reads now (the shared write checks). Local UI only: not on the phone routes. The content is private (S2).
import type { AgentsRepoPlugin } from "../adapters/agents-repo/plugin.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export function agentsRepoRoute(plugin: AgentsRepoPlugin): Route {
  return async (req, res, url) => {
    if (url.pathname === "/api/agents-repo") {
      if (req.method !== "GET") return reply(res, 405, { error: "GET only" });
      return reply(res, 200, { repos: plugin.view() });
    }
    if (url.pathname !== "/api/agents-repo/refresh") return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    if ((await readJsonWrite(req, res)) === undefined) return true;
    return reply(res, 200, { repos: await plugin.refresh() });
  };
}
