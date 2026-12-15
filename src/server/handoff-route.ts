// POST /api/tasks/handoff (P3-032): the human hands a task to a lead. The token check runs first (http.ts),
// then the shared write checks (readJsonWrite: same origin, JSON, 16 KiB). The route only builds the action
// `task.handoff` with the human source and calls requestAction: the bus, the policy engine and the audit log
// decide, and the handler does the work: a live session in the core, a new session through the launch (P3-033).
import { detectTerminal } from "../core/launch.ts";
import type { Handler } from "../core/request-action.ts";
import { HANDLERS, requestAction } from "../core/request-action.ts";
import { pluginChannelReady } from "../adapters/claude-code/channel-plugin.ts";
import { handoffHandlerWithLaunch } from "./handoff-launch.ts";
import type { HandoffDeps } from "./handoff-launch.ts";
import { startTerminal } from "./launch-route.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const HANDOFF_PATH = "/api/tasks/handoff";

/** The launch of a new session on this machine (the same flow as the chat launch). */
export function defaultHandoffDeps(platform: NodeJS.Platform = process.platform): HandoffDeps {
  return { platform, detect: () => detectTerminal(platform), start: startTerminal, pluginReady: (folder) => pluginChannelReady({ platform, folder }) };
}

export function handoffRoute(home: string, handlers: { "task.handoff"?: Handler } = { "task.handoff": handoffHandlerWithLaunch(defaultHandoffDeps()) }): Route {
  return async (req, res, url) => {
    if (url.pathname !== HANDOFF_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    const { id, ...params } = b;
    const out = await requestAction({ kind: "task.handoff", target: id, params, source: { kind: "human" } }, { home, handlers: { ...HANDLERS, ...handlers } });
    if (out.outcome === "done") return reply(res, 200, { ok: true, handoff: out.result });
    if (out.outcome === "failed") return reply(res, 409, { error: out.why });
    return reply(res, out.rule === "params" ? 400 : 403, { error: out.why, rule: out.rule });
  };
}
