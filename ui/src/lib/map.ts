// The network map layout (#88, P1-050): ZenArch in the centre, one node per connected tool on the first
// ring, and each of the tool's sessions or agents fanned out around it. Only the centre links to a tool
// (AGENTS.md rule 14: everything goes through ZenArch). Pure and deterministic: the same rows always give
// the same picture, whatever their order. No DOM here.
import type { Kind, Row } from "./rows.ts";

/** A tool node: its status is the loudest of its rows; `needs` counts the rows that wait for the human. */
export interface MapHub { key: string; label: string; x: number; y: number; kind: Kind; needs: number; count: number; reach: number }
export interface MapNode { key: string; label: string; kind: Kind; hub: string; x: number; y: number }
/** A faint node for a catalog tool that is not connected (P1-052): placed, never linked to anything. */
export interface MapGhost { key: string; x: number; y: number }
export interface MapLayout {
  hubs: MapHub[];
  nodes: MapNode[];
  ghosts: MapGhost[];
  /** Rows left off the map to keep it readable (the quietest ones). */
  more: number;
  /** The box that holds everything, for "fit". */
  box: { x: number; y: number; w: number; h: number };
}

const GAP = 66; // room between two nodes of one ring, in map units (a label fits)
const SPREAD = (200 * Math.PI) / 180; // a hub's fan opens at most this wide, facing away from the centre
const ringOf = (i: number) => 92 + i * 60; // distance of ring i from its hub
const fits = (i: number) => Math.floor((SPREAD * ringOf(i)) / GAP) + 1;
const PAD = 70; // room for labels around the box

const byKey = (a: { key: string }, b: { key: string }) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export function layout(rows: readonly Row[], max = 30, ghostKeys: readonly string[] = []): MapLayout {
  // Keep the loudest rows: needs you, stuck, working, then idle; the cut only ever drops the quietest.
  const rank: Record<Kind, number> = { needs: 0, stuck: 1, working: 2, idle: 3 };
  const kept = [...rows].sort((a, b) => rank[a.kind] - rank[b.kind] || byKey(a, b)).slice(0, Math.max(0, max));
  const groups = new Map<string, Row[]>();
  for (const r of kept) {
    groups.set(r.tool, [...(groups.get(r.tool) ?? []), r]);
  }
  const keys = [...groups.keys()].sort();
  // Hubs sit on an ellipse, wider than tall, to match the wide map panel.
  const rx = Math.max(300, keys.length * 75);
  const ry = Math.round(rx * 0.55);
  const hubs: MapHub[] = [];
  const nodes: MapNode[] = [];
  keys.forEach((key, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / keys.length;
    const hx = Math.round(Math.cos(a) * rx);
    const hy = Math.round(Math.sin(a) * ry);
    const members = [...(groups.get(key) ?? [])].sort(byKey);
    const hub: MapHub = { key, label: key, x: hx, y: hy, kind: "idle", needs: members.filter((r) => r.kind === "needs").length, count: members.length, reach: 0 };
    for (const r of members) if (rank[r.kind] < rank[hub.kind]) hub.kind = r.kind;
    hubs.push(hub);
    let ring = 0;
    let first = 0; // index of the first member on this ring
    members.forEach((r, j) => {
      if (j - first >= fits(ring)) { first = j; ring += 1; }
      const d = ringOf(ring);
      const inRing = Math.min(fits(ring), members.length - first);
      // Centred on the outward direction; outer rings shift half a gap so labels do not stack.
      const off = ((j - first - (inRing - 1) / 2) * GAP + (ring % 2) * (GAP / 2)) / d;
      hub.reach = Math.max(hub.reach, d);
      nodes.push({
        key: r.key, label: r.key.startsWith("s:") && r.group !== undefined ? (r.id ?? r.name) : r.name, kind: r.kind, hub: key,
        x: Math.round(hx + Math.cos(a + off) * d), y: Math.round(hy + Math.sin(a + off) * d),
      });
    });
  });
  // Faint nodes sit on the outer part of the first ring: an ellipse past the hubs and their fans, evenly spread.
  const reach = Math.max(0, ...hubs.map((h) => h.reach));
  const gx = rx + reach + 110;
  const gy = ry + reach + 110;
  const ghosts: MapGhost[] = [...ghostKeys].sort().map((key, i, all) => {
    const a = -Math.PI / 2 + Math.PI / all.length + (2 * Math.PI * i) / all.length;
    return { key, x: Math.round(Math.cos(a) * gx), y: Math.round(Math.sin(a) * gy) };
  });
  const xs = [0, ...hubs.map((h) => h.x), ...nodes.map((n) => n.x), ...ghosts.map((g) => g.x)];
  const ys = [0, ...hubs.map((h) => h.y), ...nodes.map((n) => n.y), ...ghosts.map((g) => g.y)];
  const x = Math.min(...xs) - PAD;
  const y = Math.min(...ys) - PAD;
  return { hubs, nodes, ghosts, more: rows.length - kept.length, box: { x, y, w: Math.max(...xs) + PAD - x, h: Math.max(...ys) + PAD - y } };
}
