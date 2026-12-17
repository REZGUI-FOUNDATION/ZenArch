// The model menu of a local gateway (P6-136): first "Automatic" (the default), then the routes the gateway really lists in plain
// names, then "a certain model" with a search over the full list. Pure. A route is only shown when the gateway lists it.
import type { Key } from "./i18n.ts";

export interface Route { id: string; group: "auto" | "fusion" }
export interface RouteItem { id: string; name: Key | string; note: Key | undefined }

const NAMES: Record<string, { name: Key; note: Key }> = {
  fast: { name: "ch.menu.fast", note: "ch.menu.fast.note" },
  smart: { name: "ch.menu.smart", note: "ch.menu.smart.note" },
  coding: { name: "ch.menu.coding", note: "ch.menu.coding.note" },
  code: { name: "ch.menu.coding", note: "ch.menu.coding.note" },
};

/** The word after `auto:` or `auto/`, or "" for the plain automatic route. */
const tail = (id: string): string => (/^auto[:/](.+)$/.exec(id)?.[1] ?? "").toLowerCase();

/** The plain name of a route id. A route we have no name for keeps its own words, with the first letter up. */
export function routeItem(r: Route): RouteItem {
  if (r.group === "fusion") return { id: r.id, name: "ch.menu.fusion", note: "ch.menu.fusion.note" };
  const t = tail(r.id);
  const known = NAMES[t];
  if (known !== undefined) return { id: r.id, ...known };
  const word = t.replace(/[-_/:]+/g, " ").trim();
  return { id: r.id, name: word === "" ? "ch.menu.auto" : word.charAt(0).toUpperCase() + word.slice(1), note: undefined };
}

export interface Menu {
  /** The routes other than the plain automatic one, fastest first. */
  routes: RouteItem[];
  /** The whole list for the search. */
  models: string[];
}

const ORDER = ["ch.menu.fast", "ch.menu.smart", "ch.menu.coding"];

export function menuOf(models: readonly string[], routes: readonly Route[]): Menu {
  const items = routes.filter((r) => !(r.group === "auto" && r.id === "auto")).map(routeItem);
  const rank = (i: RouteItem): number => (i.name === "ch.menu.fusion" ? 99 : (ORDER.indexOf(i.name as string) + 1 || 50));
  return { routes: items.sort((a, b) => rank(a) - rank(b)), models: [...models] };
}

/** The models that match a search, at most `max` of them, and how many more there are. A search matches any part of the id. */
export function findModels(models: readonly string[], query: string, max = 40): { shown: string[]; more: number } {
  const q = query.trim().toLowerCase();
  const hits = q === "" ? models : models.filter((m) => m.toLowerCase().includes(q));
  return { shown: hits.slice(0, max), more: Math.max(0, hits.length - max) };
}

/** Before the list is read, a route is known by its id: fusion, or auto with a colon or a slash. */
const inferRoute = (id: string): Route | undefined => (/^fusion/.test(id) ? { id, group: "fusion" } : /^auto[:/]/.test(id) ? { id, group: "auto" } : undefined);

/** The name of the saved model for the button under the box: "" is the automatic one. */
export function modelLabel(model: string, routes: readonly Route[]): { key: Key } | { text: string } {
  if (model === "" || model === "auto") return { key: "ch.menu.auto" };
  const r = routes.find((x) => x.id === model) ?? inferRoute(model);
  if (r !== undefined) { const n = routeItem(r).name; return n.startsWith("ch.menu.") ? { key: n as Key } : { text: n }; }
  return { text: model };
}
