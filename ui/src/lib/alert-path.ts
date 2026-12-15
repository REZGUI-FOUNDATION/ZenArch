// Alert paths on the network map (P1-086, board 15/12/2026): the links from the centre down to a node that needs the
// human or is stuck take that node's colour, all the way, so the eye follows the path to it. Every other link stays
// neutral. Pure, no DOM.
import type { MapLayout } from "./map.ts";

/** The states that colour a path: needs you wins over stuck where two paths share a link. */
export type Alert = "needs" | "stuck";

/**
 * The alert of each link on a path from the centre to an alerting node. A link is named by its lower end: a tool
 * key for the centre-to-tool link, a node key for the link from the node to the one above it (or its tool).
 */
export function alertPaths(m: MapLayout): Map<string, Alert> {
  const at = new Map(m.nodes.map((n) => [n.key, n]));
  const out = new Map<string, Alert>();
  const mark = (key: string, a: Alert) => { if (out.get(key) !== "needs") out.set(key, a); };
  for (const n of m.nodes) {
    if (n.kind !== "needs" && n.kind !== "stuck") continue;
    const a: Alert = n.kind;
    let key: string | undefined = n.key;
    for (let hops = 0; key !== undefined && hops < 64; hops++) {
      mark(key, a);
      key = at.get(key)?.parent;
    }
    mark(n.hub, a);
  }
  return out;
}
