// GET /api/agents-repo (P5-054) gives what the plugin read of the shared agents repos; POST /api/agents-repo/refresh
// reads now (the shared write checks); POST /api/agents-repo/act (P5-068) is one act of the human on a repo: the action
// `repo.act` through the policy engine and the audit. Local UI only: not on the phone routes, not an MCP tool. The content is private (S2).
import type { AgentsRepoPlugin } from "../adapters/agents-repo/plugin.ts";
import { repoActHandler } from "../core/repo-act.ts";
import type { Gh } from "../core/repair/share-gh.ts";
import { HANDLERS, requestAction } from "../core/request-action.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export function agentsRepoRoute(plugin: AgentsRepoPlugin, act?: { home: string; gh: Gh }): Route {
  return async (req, res, url) => {
    if (url.pathname === "/api/agents-repo") {
      if (req.method !== "GET") return reply(res, 405, { error: "GET only" });
      return reply(res, 200, { repos: plugin.view() });
    }
    if (url.pathname === "/api/agents-repo/act" && act !== undefined) {
      if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
      const body = await readJsonWrite(req, res);
      if (body === undefined) return true;
      const { repo, ...params } = (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
      const out = await requestAction({ kind: "repo.act", target: repo, params, source: { kind: "human" } }, { home: act.home, handlers: { ...HANDLERS, "repo.act": repoActHandler(act.gh) } });
      if (out.outcome !== "done") return reply(res, out.outcome === "failed" ? 502 : 422, { outcome: out.outcome, why: out.why });
      void plugin.refresh().catch(() => undefined); // silent: the act is done; the next read shows the state
      return reply(res, 200, { outcome: "done", result: out.result });
    }
    if (url.pathname !== "/api/agents-repo/refresh") return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    if ((await readJsonWrite(req, res)) === undefined) return true;
    return reply(res, 200, { repos: await plugin.refresh() });
  };
}
