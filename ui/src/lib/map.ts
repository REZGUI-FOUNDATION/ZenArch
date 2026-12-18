// The network map layout (#88, P1-050): ZenArch in the centre, one node per connected tool on the first
// ring, its containers and rows around it in sunflower spirals (board 15/12/2026, lib/sunflower.ts). Only the centre links to a tool
// (AGENTS.md rule 14: everything goes through ZenArch). Pure and deterministic: the same rows always give
// the same picture, whatever their order. No DOM here.
import type { Protection } from "./protection.ts";
import { COMPANY_TOOL } from "./rows.ts";
import type { Kind, Row } from "./rows.ts";
import { flower } from "./sunflower.ts";
import { parents } from "./tree.ts";

/** A tool node: its status is the loudest of its rows; `needs` counts the rows that wait for the human. */
/** `label`: the tool key; `kids`: how many nodes hang from it directly (containers, or rows with no container). */
export interface MapHub { key: string; label: string; x: number; y: number; kind: Kind; needs: number; count: number; kids: number; reach: number; tree: boolean }
/** `parent` (company trees only, P1-076): the node it hangs from; absent for a top agent, which hangs from its hub. */
/** `holds` (board 15/12/2026): a container node between a tool and its rows (an agent company, or a project folder of
 * sessions with `folder`), and how many rows it holds; its label is the container's name. */
/** `path` (P1-092): a folder node's full path, for its title only. */
export interface MapNode { key: string; label: string; kind: Kind; hub: string; x: number; y: number; parent?: string; depth: number; holds?: number; folder?: true; path?: string; /** A session's protection level (P6-151). */ protection?: Protection; /** Unknown (P6-152): drawn dashed. */ unknown?: true }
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

const LEAF = 40; // room around a row node: neighbours never closer than 80, past their push radius (30 + 30), so labels clear
const OWN_BOX = 30; // room around a container node
const OWN_HUB = 40; // room around a tool node (its push radius)
const CLEAR = 110; // room kept around the centre (its push radius 64, plus labels)
const PAD = 70; // room for labels around the box

/** The angle of a point on the hub ellipse (rx, ry), as used to place the hubs. */
export const ringAngle = (x: number, y: number, rx: number, ry: number) => Math.atan2(y / ry, x / rx);

const byKey = (a: { key: string }, b: { key: string }) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * `open(key, count)`: whether a tool or container shows what is under it (`count`: its direct children, or the rows
 * of a container); a closed one keeps no room for them, so its hidden nodes wait on its own spot.
 */
export function layout(input: readonly Row[], max = 30, open: (key: string, count: number) => boolean = () => true): MapLayout {
  // An unknown row that last said "working" is not drawn as working: a neutral dashed node (P6-152).
  const rows = input.map((r): Row => (r.unknown === true && r.kind === "working" ? { ...r, kind: "idle" } : r));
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
  const room = (key: string, n: number, own: number) => (open(key, n) ? flower(n, LEAF, own).extent : own);
  keys.forEach((key, i) => {
    const a = Math.PI + (2 * Math.PI * i) / keys.length; // the first tool on the left: the panel is wide, so two tools sit side by side
    const members = [...(groups.get(key) ?? [])].sort(byKey);
    const head = members[0];
    const hub: MapHub = { key, label: head?.tool ?? key, x: 0, y: 0, kind: "idle", needs: members.filter((r) => r.kind === "needs").length, count: members.length, kids: members.length, reach: 0, tree: key.startsWith(COMPANY_TOOL) };
    for (const r of members) if (rank[r.kind] < rank[hub.kind]) hub.kind = r.kind;
    hubs.push(hub);
    // Board 15/12/2026: one node per tool; its containers branch from it (each agent company; project folders of sessions
    // when there are two or more), and each row hangs from its container, agents in their reportsTo tree.
    const where = (r: Row) => r.folder ?? r.group; // a folder is told apart by its full path (P1-092), else by its name
    const folders = hub.tree ? [] : [...new Set(members.flatMap((r) => (r.group === undefined ? [] : [where(r)])))].sort();
    const boxOf = (r: Row): string | undefined => (hub.tree ? (r.container === undefined ? undefined : `c:${key}:${r.container}`) : folders.length > 1 && r.group !== undefined ? `f:${key}:${where(r)}` : undefined);
    const boxes = new Map<string, { label: string; kind: Kind; rows: Row[]; path?: string }>();
    const loose: Row[] = [];
    for (const r of members) {
      const k = boxOf(r);
      const b = k === undefined ? undefined : (boxes.get(k) ?? { label: hub.tree ? (r.group ?? r.container ?? k) : (r.group ?? k), kind: r.kind, rows: [], ...(hub.tree || r.folder === undefined ? {} : { path: r.folder }) });
      if (k === undefined || b === undefined) { loose.push(r); continue; }
      b.rows.push(r);
      if (rank[r.kind] < rank[b.kind]) b.kind = r.kind;
      boxes.set(k, b);
    }
    // The tool's children, in a stable order: containers (each with its own flower) and loose rows.
    const kids = [...[...boxes].map(([k, b]) => ({ key: k, kind: b.kind, room: room(k, b.rows.length, OWN_BOX) })), ...loose.map((r) => ({ key: r.key, kind: r.kind, room: LEAF }))]
      .sort(byKey); // by key, never by state: a state change must not move nodes (no motion, no CPU)
    hub.kids = kids.length;
    const cell = Math.max(LEAF, ...kids.map((k) => k.room));
    hub.reach = open(key, kids.length) ? flower(kids.length, cell, OWN_HUB).extent : OWN_HUB;
    // The tool moves out from the centre to make room for its flower, along its own direction on the ellipse.
    const base = Math.hypot(Math.cos(a) * rx, Math.sin(a) * ry);
    const k = Math.max(1, (CLEAR + hub.reach) / base);
    hub.x = Math.round(Math.cos(a) * rx * k);
    hub.y = Math.round(Math.sin(a) * ry * k);
    const put = (n: MapNode) => { nodes.push(n); return n; };
    const spots = flower(kids.length, cell, OWN_HUB, a).spots;
    kids.forEach((kid, j) => {
      const s = open(key, kids.length) ? spots[j] : undefined;
      const x = hub.x + Math.round(s?.x ?? 0);
      const y = hub.y + Math.round(s?.y ?? 0);
      const b = boxes.get(kid.key);
      const r = loose.find((m) => m.key === kid.key);
      if (r !== undefined) { put({ key: r.key, label: hub.tree ? r.name : r.key.startsWith("s:") && r.group !== undefined ? (r.id ?? r.name) : r.name, kind: r.kind, hub: key, x, y, depth: 0, ...(r.protection === undefined ? {} : { protection: r.protection }), ...(r.unknown === true ? { unknown: true as const } : {}) }); return; }
      if (b === undefined) return;
      put({ key: kid.key, label: b.label, kind: b.kind, hub: key, x, y, depth: 0, holds: b.rows.length, ...(hub.tree ? {} : { folder: true as const }), ...(b.path === undefined ? {} : { path: b.path }) });
      // Its rows around it, the top of each reportsTo tree nearest (never across containers).
      const up = parents(b.rows.map((m) => (m.reportsTo === undefined ? { key: m.key } : { key: m.key, reportsTo: m.reportsTo })));
      const depth = (m: string): number => { let d = 0; for (let at = up.get(m); at !== undefined && d < 64; at = up.get(at)) d++; return d; };
      const order = [...b.rows].sort((p, q) => depth(p.key) - depth(q.key) || byKey(p, q));
      const shown = open(kid.key, order.length);
      const inner = flower(order.length, LEAF, OWN_BOX, Math.atan2(y, x)).spots;
      order.forEach((m, n) => {
        const s2 = shown ? inner[n] : undefined;
        const node: MapNode = { key: m.key, label: hub.tree ? m.name : (m.id ?? m.name), kind: m.kind, hub: key, x: x + Math.round(s2?.x ?? 0), y: y + Math.round(s2?.y ?? 0), depth: depth(m.key) + 1, parent: up.get(m.key) ?? kid.key, ...(m.protection === undefined ? {} : { protection: m.protection }), ...(m.unknown === true ? { unknown: true as const } : {}) };
        put(node);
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
