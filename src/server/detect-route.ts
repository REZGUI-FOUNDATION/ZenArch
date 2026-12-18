// POST /api/assistant/detect (P6-126): look for local gateways at the fixed loopback places and the saved
// ones. Mounted by assistant-route.ts after the token check; the write passes readJsonWrite. It only reads
// (GET /models on loopback), and says which gateway apps are installed (existence only): nothing is saved, and no key goes to a place that was only discovered.
import { discoverGateways } from "../core/gateway-discovery.ts";
import type { DiscoverOptions } from "../core/gateway-discovery.ts";
import { hasKeyFile } from "../core/app-key.ts";
import { findInstalls } from "../core/gateway-install.ts";
import type { Env } from "../core/gateway-install.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export function detectRoute(home: string, options: DiscoverOptions = {}, env: Env = process.env): Route {
  return async (req, res, url) => {
    if (url.pathname !== "/api/assistant/detect") return false;
    if ((await readJsonWrite(req, res)) === undefined) return true;
    // `installs` is what ZenArch sees of the apps on this PC (gateway-install.ts): the file or folder is there, and whether
    // a key file may be read with the person's click (app-key.ts). It is found by existence only; nothing is run or read.
    const installs = findInstalls(env).map((i) => ({ ...i, ...(hasKeyFile(i.kind, env) ? { keyFile: true } : {}) }));
    return reply(res, 200, { gateways: await discoverGateways(home, options), installs });
  };
}
