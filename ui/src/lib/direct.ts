// Direct links of the network map (P1-076): a torii-red link from the centre straight to an agent deep in a
// tool while the assistant is in direct contact with it. It is drawn straight, but it is still a route
// through ZenArch (AGENTS.md rule 14): the request passes the event bus, the policy engine and the audit
// log like any other; the line only shows who the assistant talks to. Pure, no DOM.
// The signal (row key to the time of the assistant's last direct contact) does not exist yet: P1-077.
import { isLive } from "./contact.ts";
import type { MapLayout, MapNode } from "./map.ts";

export interface DirectLink { key: string; label: string; x: number; y: number }

/** One link per node the assistant contacted in the last minute; a hidden node gives its end to the nearest drawn node above it, else its hub. */
export function directLinks(m: MapLayout, direct: ReadonlyMap<string, number>, now: number, seen: (n: MapNode) => boolean): DirectLink[] {
  const hubs = new Map(m.hubs.map((h) => [h.key, h]));
  const nodes = new Map(m.nodes.map((n) => [n.key, n]));
  const out: DirectLink[] = [];
  for (const n of m.nodes) {
    if (!isLive(direct.get(n.key), now)) continue;
    let at: MapNode | undefined = n;
    while (at !== undefined && !seen(at)) at = at.parent === undefined ? undefined : nodes.get(at.parent);
    const end = at ?? hubs.get(n.hub) ?? n;
    out.push({ key: n.key, label: n.label, x: end.x, y: end.y });
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
