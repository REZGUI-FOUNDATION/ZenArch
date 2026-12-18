// GET /api/adapters (P6-154): the certification level each shipped adapter declares in its manifest, read only.
// The level is set from what `node scripts/adapter-kit.mjs` shows; CI refuses a manifest that says more or less.
import { adapterLevels } from "../adapters/manifests.ts";
import type { Route } from "./http.ts";
import { reply } from "./write.ts";

export function adaptersRoute(): Route {
  const body = { adapters: adapterLevels() };
  return (req, res, url) => {
    if (url.pathname !== "/api/adapters") return false;
    if (req.method !== "GET") return reply(res, 405, { error: "GET only" });
    return reply(res, 200, body);
  };
}
