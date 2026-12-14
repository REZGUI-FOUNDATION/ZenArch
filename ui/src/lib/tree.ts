// The company tree of the network map (P1-076): an agent company's agents placed as a real tree that grows
// away from the centre, each agent under the agent it reports to. Pure and deterministic, no DOM.
// A parent that is missing (it ended, or the map cut it) or a reporting loop makes a top agent: never guessed.

export interface TreeItem { key: string; reportsTo?: string }
/** `along` grows away from the hub, `across` is the sideways offset; both in map units. */
export interface TreeSpot { key: string; parent?: string; depth: number; along: number; across: number }

/** A hub opens by default when it has this many children or fewer. */
export const OPEN_MAX = 8;

/** Whether a hub shows what is under it: the user's choice, else open when it has OPEN_MAX children or fewer. */
export const isOpen = (key: string, count: number, chosen: ReadonlyMap<string, boolean>): boolean => chosen.get(key) ?? count <= OPEN_MAX;

/** The parent of each key, inside the given items only; loops are cut at their smallest key. */
export function parents(items: readonly TreeItem[]): Map<string, string | undefined> {
  const keys = new Set(items.map((i) => i.key));
  const up = new Map<string, string | undefined>();
  for (const i of items) up.set(i.key, i.reportsTo !== undefined && i.reportsTo !== i.key && keys.has(i.reportsTo) ? i.reportsTo : undefined);
  for (const start of [...keys].sort()) {
    const path: string[] = [];
    let at: string | undefined = start;
    while (at !== undefined && !path.includes(at)) { path.push(at); at = up.get(at); }
    if (at !== undefined) up.set(path.slice(path.indexOf(at)).sort()[0] ?? at, undefined); // a loop: its smallest key becomes a top agent
  }
  return up;
}

/** Spots for a tree: depth d sits at `first + d * step`; leaves take one `gap` each, a parent sits over its children. */
export function treeSpots(items: readonly TreeItem[], gap: number, step: number, first: number): TreeSpot[] {
  const up = parents(items);
  const kids = new Map<string, string[]>();
  const roots: string[] = [];
  for (const k of [...up.keys()].sort()) {
    const p = up.get(k);
    if (p === undefined) roots.push(k);
    else kids.set(p, [...(kids.get(p) ?? []), k]);
  }
  const out: TreeSpot[] = [];
  let slot = 0;
  const place = (key: string, depth: number): number => {
    const mine = kids.get(key) ?? [];
    const spot: TreeSpot = { key, depth, along: first + depth * step, across: 0 };
    const p = up.get(key);
    if (p !== undefined) spot.parent = p;
    out.push(spot);
    if (mine.length === 0) spot.across = slot++;
    else {
      const xs = mine.map((k) => place(k, depth + 1));
      spot.across = ((xs[0] ?? 0) + (xs[xs.length - 1] ?? 0)) / 2;
    }
    return spot.across;
  };
  for (const r of roots) place(r, 0);
  const mid = (slot - 1) / 2;
  for (const s of out) s.across = (s.across - mid) * gap;
  return out;
}
