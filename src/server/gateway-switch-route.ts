// POST /api/assistant/switch (P6-132): the person says yes to "Go on with X?", and may save or remove "always".
// Body: { gatewayId, always? } makes that saved gateway active; { always } alone only saves the choice (false turns it off).
// A write, not on the phone listener. Audited as `assistant.gateway.switch` with the ids and never a key.
import { readSettings } from "../core/local-model.ts";
import type { Log } from "./gateways-route.ts";
import type { GatewayWatch } from "./gateway-watch.ts";
import { readAlways, switchTo, writeAlways } from "./gateway-switch.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const SWITCH_PATH = "/api/assistant/switch";

export function switchRoute(home: string, watch: GatewayWatch, log: Log, onModel?: () => void): Route {
  return async (req, res, url) => {
    if (url.pathname !== SWITCH_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const { gatewayId, always } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    if ((gatewayId !== undefined && typeof gatewayId !== "string") || (always !== undefined && typeof always !== "boolean") || (gatewayId === undefined && always === undefined)) {
      return reply(res, 400, { error: "gatewayId is text, always is true or false, and one of them is needed" });
    }
    if (typeof gatewayId === "string") {
      if (readSettings(home).active === gatewayId) return reply(res, 409, { error: "this gateway is already the active one" });
      const done = await switchTo(home, gatewayId);
      if (!done.ok) return reply(res, done.code === "unknown" ? 404 : 409, { error: done.code === "unknown" ? "no saved gateway has this id" : "that gateway does not answer now", code: done.code });
      onModel?.();
      log({ action: "assistant.gateway.switch", target: gatewayId, detail: { auto: false, modelSet: done.model !== "" } });
    }
    if (typeof always === "boolean" && always !== readAlways(home)) {
      writeAlways(home, always);
      log({ action: "assistant.gateway.always", target: "local-model", detail: { always } });
    }
    void watch.tick(); // the screen hears the new state from the live stream
    return reply(res, 200, { ok: true, ...watch.view() });
  };
}
