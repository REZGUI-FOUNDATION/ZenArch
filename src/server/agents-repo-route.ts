// GET /api/agents-repo (P5-054) gives what the plugin read of the shared agents repos; POST /api/agents-repo/refresh
// reads now (the shared write checks); POST /api/agents-repo/repos saves the names (P5-060, the human, audited); POST /api/agents-repo/alerts turns the Telegram alerts on or off (P5-075);
// POST /api/agents-repo/act (P5-068) is one act of the human on a repo: the action `repo.act` through the policy engine
// and the audit. Local UI only: not on the phone routes, not an MCP tool. The content is private (S2).
import type { AgentsRepoPlugin } from "../adapters/agents-repo/plugin.ts";
import type { RepoView } from "../adapters/agents-repo/read.ts";
import { health } from "../core/agents-health.ts";
import { readAgentsRepos, saveAgentsRepos } from "../core/agents-repos.ts";
import { alertsStatus, setAlerts } from "../core/repo-alerts-switch.ts";
import { repoActHandler } from "../core/repo-act.ts";
import type { Gh } from "../core/repair/share-gh.ts";
import { HANDLERS, requestAction } from "../core/request-action.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

/** The names the human set, and what was ignored in them: names only, never content. */
const names = (home: string) => { const r = readAgentsRepos(home); return { names: r.repos, notes: r.notes, alerts: alerts(home) }; };

/** The Telegram alerts switch and its state (P5-075): counts only, never a chat id. */
function alerts(home: string) {
  try {
    return alertsStatus(home);
  } catch {
    // silent: a damaged chats file shows the switch as off; the Settings page shows the damage elsewhere
    return { on: false, state: "off", paired: 0, ready: 0 };
  }
}

/** Each agent gets its `health` (P5-065); an agent without a card is `unknown`. */
const withHealth = (views: RepoView[], now: Date) => views.map((v) => ({ ...v, agents: v.agents.map((a) => ({ ...a, health: a.fromCard ? health(a.fromCard, now) : "unknown" })) }));

/** `home` for the names; `gh` turns on the act route; `now` is the clock for the health. */
export function agentsRepoRoute(plugin: AgentsRepoPlugin, act: { home: string; gh?: Gh; now?: () => Date }): Route {
  const home = act.home;
  const now = act.now ?? (() => new Date());
  return async (req, res, url) => {
    if (url.pathname === "/api/agents-repo") {
      if (req.method !== "GET") return reply(res, 405, { error: "GET only" });
      return reply(res, 200, { repos: withHealth(plugin.view(), now()), ...names(home) });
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
      return reply(res, 200, { repos: withHealth(await plugin.refresh(), now()), ...names(home) });
    }
    if (url.pathname === "/api/agents-repo/alerts") {
      if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
      const body = await readJsonWrite(req, res);
      if (body === undefined) return true;
      const on = (body as { on?: unknown }).on;
      if (typeof on !== "boolean") return reply(res, 400, { error: "on must be true or false" });
      try {
        return reply(res, 200, { alerts: setAlerts(home, { kind: "human", id: "board" }, on) });
      } catch (e) {
        return reply(res, 400, { error: (e as Error).message });
      }
    }
    if (url.pathname === "/api/agents-repo/act" && act.gh !== undefined) {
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
    return reply(res, 200, { repos: withHealth(await plugin.refresh(), now()) });
  };
}
