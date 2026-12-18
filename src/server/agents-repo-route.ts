// GET /api/agents-repo (P5-054) gives what the plugin read of the shared agents repos; POST /api/agents-repo/refresh
// reads now (the shared write checks); POST /api/agents-repo/repos saves the names (P5-060, the human, audited). Local UI only: not on the phone routes. The content is private (S2).
import type { AgentsRepoPlugin } from "../adapters/agents-repo/plugin.ts";
import { readAgentsRepos, saveAgentsRepos } from "../core/agents-repos.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

/** The names the human set, and what was ignored in them: names only, never content. */
const names = (home: string) => { const r = readAgentsRepos(home); return { names: r.repos, notes: r.notes }; };

export function agentsRepoRoute(plugin: AgentsRepoPlugin, home: string): Route {
  return async (req, res, url) => {
    if (url.pathname === "/api/agents-repo") {
      if (req.method !== "GET") return reply(res, 405, { error: "GET only" });
      return reply(res, 200, { repos: plugin.view(), ...names(home) });
    }
    if (url.pathname === "/api/agents-repo/repos") {
      if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
      const body = await readJsonWrite(req, res);
      if (body === undefined) return true;
      try {
        saveAgentsRepos(home, { kind: "human", id: "board" }, (body as { repos?: unknown }).repos);
      } catch (e) {
        return reply(res, 400, { error: (e as Error).message });
      }
      return reply(res, 200, { repos: await plugin.refresh(), ...names(home) });
    }
    if (url.pathname !== "/api/agents-repo/refresh") return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    if ((await readJsonWrite(req, res)) === undefined) return true;
    return reply(res, 200, { repos: await plugin.refresh() });
  };
}
