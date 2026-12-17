// POST /api/assistant/detect (P6-126): look for local gateways at the fixed loopback places and the saved
// ones. Mounted by assistant-route.ts after the token check; the write passes readJsonWrite. It only reads
// (GET /models on loopback): nothing is saved, and no key goes to a place that was only discovered.
import { discoverGateways } from "../core/gateway-discovery.ts";
import type { DiscoverOptions } from "../core/gateway-discovery.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export function detectRoute(home: string, options: DiscoverOptions = {}): Route {
  return async (req, res, url) => {
    if (url.pathname !== "/api/assistant/detect") return false;
    if ((await readJsonWrite(req, res)) === undefined) return true;
    return reply(res, 200, { gateways: await discoverGateways(home, options) });
  };
}
