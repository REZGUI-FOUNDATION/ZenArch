// The network map layout (#88, P1-050): ZenArch in the centre, one node per connected tool on the first
// ring, and each of the tool's sessions or agents fanned out around it. Only the centre links to a tool
// (AGENTS.md rule 14: everything goes through ZenArch). Pure and deterministic: the same rows always give
// the same picture, whatever their order. No DOM here.
import { COMPANY_TOOL } from "./rows.ts";
import type { Kind, Row } from "./rows.ts";
import { treeSpots } from "./tree.ts";

/** A tool node: its status is the loudest of its rows; `needs` counts the rows that wait for the human. */
/** `label`: the tool key; `kids`: how many nodes hang from it directly (containers, or rows with no container). */
export interface MapHub { key: string; label: string; x: number; y: number; kind: Kind; needs: number; count: number; kids: number; reach: number; tree: boolean }
/** `parent` (company trees only, P1-076): the node it hangs from; absent for a top agent, which hangs from its hub. */
/** `holds` (board 15/12/2026): a container node between a tool and its rows (an agent company, or a project folder of
 * sessions with `folder`), and how many rows it holds; its label is the container's name. */
export interface MapNode { key: string; label: string; kind: Kind; hub: string; x: number; y: number; parent?: string; depth: number; holds?: number; folder?: true }
/** The "+" add slot (P1-074): where a new tool would go. Its dashed line to the centre is not a route (rule 14). */
export interface MapAdd { x: number; y: number }
export interface MapLayout {
  hubs: MapHub[];
  nodes: MapNode[];
  add: MapAdd;
  /** The first ring: the ellipse the hubs and the add slot sit on. */
  ring: { rx: number; ry: number };
  /** Rows left off the map to keep it readable (the quietest ones). */
  more: number;
  /** The box that holds everything, for "fit". */
  box: { x: number; y: number; w: number; h: number };
}

const GAP = 66; // room between two nodes of one ring, in map units (a label fits)
const SPREAD = (200 * Math.PI) / 180; // a hub's fan opens at most this wide, facing away from the centre
const ringOf = (i: number) => 92 + i * 60; // distance of ring i from its hub
const fits = (i: number) => Math.floor((SPREAD * ringOf(i)) / GAP) + 1;
const STEP = 78; // room between two levels of a company tree
const TREE_GAP = 100; // room between two agents side by side in a tree (their full names fit)
const PAD = 70; // room for labels around the box

/** The angle of a point on the hub ellipse (rx, ry), as used to place the hubs. */
export const ringAngle = (x: number, y: number, rx: number, ry: number) => Math.atan2(y / ry, x / rx);

const byKey = (a: { key: string }, b: { key: string }) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export function layout(rows: readonly Row[], max = 30): MapLayout {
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
    const head = members[0];
    const hub: MapHub = { key, label: head?.tool ?? key, x: hx, y: hy, kind: "idle", needs: members.filter((r) => r.kind === "needs").length, count: members.length, kids: members.length, reach: 0, tree: key.startsWith(COMPANY_TOOL) };
    for (const r of members) if (rank[r.kind] < rank[hub.kind]) hub.kind = r.kind;
    hubs.push(hub);
    // Board 15/12/2026: one node per tool; its containers branch from it (each agent company; project folders of sessions
    // when there are two or more), and each row hangs from its container, agents in their reportsTo tree.
    const folders = hub.tree ? [] : [...new Set(members.flatMap((r) => (r.group === undefined ? [] : [r.group])))].sort();
    const boxOf = (r: Row): string | undefined => (hub.tree ? (r.container === undefined ? undefined : `c:${key}:${r.container}`) : folders.length > 1 && r.group !== undefined ? `f:${key}:${r.group}` : undefined);
    if (hub.tree || folders.length > 1) {
      const info = new Map<string, { label: string; kind: Kind; holds?: number; folder?: true }>(members.map((r) => [r.key, { label: hub.tree ? r.name : (r.id ?? r.name), kind: r.kind }]));
      const boxAt = new Map(members.map((r) => [r.key, boxOf(r)]));
      const items: { key: string; reportsTo?: string }[] = [];
      for (const r of members) {
        const box = boxOf(r);
        const up = r.reportsTo !== undefined && boxAt.has(r.reportsTo) && boxAt.get(r.reportsTo) === box ? r.reportsTo : box; // never across containers
        items.push(up === undefined ? { key: r.key } : { key: r.key, reportsTo: up });
        if (box === undefined) continue;
        const b = info.get(box);
        if (b === undefined) { items.push({ key: box }); info.set(box, { label: hub.tree ? (r.group ?? r.container ?? box) : (r.group ?? box), kind: r.kind, holds: 1, ...(hub.tree ? {} : { folder: true as const }) }); }
        else { b.holds = (b.holds ?? 0) + 1; if (rank[r.kind] < rank[b.kind]) b.kind = r.kind; }
      }
      hub.kids = items.filter((i) => i.reportsTo === undefined).length;
      for (const s of treeSpots(items, TREE_GAP, STEP, ringOf(0))) {
        const r = info.get(s.key);
        if (r === undefined) continue;
        const x = hx + Math.cos(a) * s.along - Math.sin(a) * s.across;
        const y = hy + Math.sin(a) * s.along + Math.cos(a) * s.across;
        hub.reach = Math.max(hub.reach, Math.hypot(x - hx, y - hy));
        const n: MapNode = { key: s.key, label: r.label, kind: r.kind, hub: key, x: Math.round(x), y: Math.round(y), depth: s.depth };
        if (s.parent !== undefined) n.parent = s.parent;
        if (r.holds !== undefined) n.holds = r.holds;
        if (r.folder) n.folder = true;
        nodes.push(n);
      }
      return;
    }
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
        key: r.key, label: r.key.startsWith("s:") && r.group !== undefined ? (r.id ?? r.name) : r.name, kind: r.kind, hub: key, depth: 0,
        x: Math.round(hx + Math.cos(a + off) * d), y: Math.round(hy + Math.sin(a + off) * d),
      });
    });
  });
  // The add slot sits on the first ring, in the middle of the widest gap between hubs (straight up with no hub).
  // It comes from the data alone, so it moves to the new widest gap when a tool connects.
  const angles = hubs.map((h) => ringAngle(h.x, h.y, rx, ry)).sort((p, q) => p - q);
  let mid = -Math.PI / 2;
  let widest = -1;
  angles.forEach((a, i) => {
    const gap = (angles[i + 1] ?? (angles[0] ?? 0) + 2 * Math.PI) - a;
    if (gap > widest + 1e-3) { widest = gap; mid = a + gap / 2; }
  });
  const add: MapAdd = { x: Math.round(Math.cos(mid) * rx), y: Math.round(Math.sin(mid) * ry) };
  const xs = [0, add.x, ...hubs.map((h) => h.x), ...nodes.map((n) => n.x)];
  const ys = [0, add.y, ...hubs.map((h) => h.y), ...nodes.map((n) => n.y)];
  const x = Math.min(...xs) - PAD;
  const y = Math.min(...ys) - PAD;
  return { hubs, nodes, add, ring: { rx, ry }, more: rows.length - kept.length, box: { x, y, w: Math.max(...xs) + PAD - x, h: Math.max(...ys) + PAD - y } };
}

/** Which nodes are drawn: those whose tool is open and whose every container above them is open too. */
export function shownWith(m: MapLayout, open: (key: string) => boolean): (n: MapNode) => boolean {
  const at = new Map(m.nodes.map((n) => [n.key, n]));
  const seen = (n: MapNode): boolean => {
    const p = n.parent === undefined ? undefined : at.get(n.parent);
    return p === undefined ? open(n.hub) : (p.holds === undefined || open(p.key)) && seen(p);
  };
  return seen;
}
