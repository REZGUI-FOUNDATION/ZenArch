// The command map layout (#88): your assistant in the centre, one hub per project or agent company on a
// ring around it, and each session or agent fanned out from its hub. Pure and deterministic: the same
// rows always give the same picture, whatever their order. No DOM here.
import type { Kind, Row } from "./rows.ts";

export interface MapHub { key: string; label: string; x: number; y: number }
export interface MapNode { key: string; label: string; kind: Kind; hub: string; x: number; y: number }
export interface MapLayout {
  hubs: MapHub[];
  nodes: MapNode[];
  /** Rows left off the map to keep it readable (the quietest ones). */
  more: number;
  /** The box that holds everything, for "fit". */
  box: { x: number; y: number; w: number; h: number };
}

/** Hub key of rows that have no project or company. */
export const NO_HUB = "";
const FAN = 7; // nodes per ring around a hub
const NODE_GAP = 26; // degrees between two nodes of one ring
const PAD = 70; // room for labels around the box

const byKey = (a: { key: string }, b: { key: string }) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export function layout(rows: readonly Row[], max = 30): MapLayout {
  // Keep the loudest rows: needs you, stuck, working, then idle; the cut only ever drops the quietest.
  const rank: Record<Kind, number> = { needs: 0, stuck: 1, working: 2, idle: 3 };
  const kept = [...rows].sort((a, b) => rank[a.kind] - rank[b.kind] || byKey(a, b)).slice(0, Math.max(0, max));
  const groups = new Map<string, Row[]>();
  for (const r of kept) {
    const g = r.group ?? NO_HUB;
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }
  const keys = [...groups.keys()].sort();
  const ringR = Math.max(170, keys.length * 52);
  const hubs: MapHub[] = [];
  const nodes: MapNode[] = [];
  keys.forEach((key, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / keys.length;
    const hx = Math.round(Math.cos(a) * ringR);
    const hy = Math.round(Math.sin(a) * ringR);
    hubs.push({ key, label: key, x: hx, y: hy });
    const members = [...(groups.get(key) ?? [])].sort(byKey);
    members.forEach((r, j) => {
      const ring = Math.floor(j / FAN);
      const inRing = Math.min(FAN, members.length - ring * FAN);
      const slot = j % FAN;
      // Spread around the outward direction; outer rings shift half a gap so labels do not stack.
      const off = ((slot - (inRing - 1) / 2) * NODE_GAP + (ring % 2) * (NODE_GAP / 2)) * (Math.PI / 180);
      const d = 82 + ring * 56;
      nodes.push({
        key: r.key, label: r.key.startsWith("s:") && r.group !== undefined ? (r.id ?? r.name) : r.name, kind: r.kind, hub: key,
        x: Math.round(hx + Math.cos(a + off) * d), y: Math.round(hy + Math.sin(a + off) * d),
      });
    });
  });
  const xs = [0, ...hubs.map((h) => h.x), ...nodes.map((n) => n.x)];
  const ys = [0, ...hubs.map((h) => h.y), ...nodes.map((n) => n.y)];
  const x = Math.min(...xs) - PAD;
  const y = Math.min(...ys) - PAD;
  return { hubs, nodes, more: rows.length - kept.length, box: { x, y, w: Math.max(...xs) + PAD - x, h: Math.max(...ys) + PAD - y } };
}
