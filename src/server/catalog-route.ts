// GET /api/catalog (P1-052). Read only, behind the same token guard as every /api route: the tools ZenArch
// has an adapter for or plans one for, so the network map can show the ones that are not connected.
import { adapterLevels } from "../adapters/manifests.ts";
import { loadCatalog } from "../adapters/catalog.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";

export function catalogRoute(): Route {
  const levels = new Map(adapterLevels().map((a) => [a.id, a.level]));
  const catalog = JSON.stringify(loadCatalog().map((e) => (levels.get(e.id) ? { ...e, level: levels.get(e.id) } : e)));
  return (_req, res, url) => {
    if (url.pathname !== "/api/catalog") return false;
    send(res, 200, "application/json; charset=utf-8", catalog);
    return true;
  };
}
