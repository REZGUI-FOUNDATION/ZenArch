// The elastic map (P1-078): drag a hub or a node and its links pull like rubber strings; the linked nodes
// follow and settle back to their layout spots. The loop runs on requestAnimationFrame only while something
// moves and stops at rest (no idle CPU on a dual-core laptop). Under prefers-reduced-motion there is no
// simulation: a drag on a node moves the view, as on the background.
import { useEffect, useRef, useState } from "react";
import type { MapLayout } from "../lib/map.ts";
import { turn } from "../lib/rotate.ts";
import type { Box } from "../lib/rotate.ts";
import { buildSim, pin, settled, spots, step } from "../lib/springs.ts";
import type { Point, Sim } from "../lib/springs.ts";

const CENTRE = "#centre"; // never a row key (those start with s: or a:) nor a tool key

/** The bodies and links of the map as drawn: the fixed centre, the hubs, and the nodes of open hubs. */
function world(m: MapLayout, open: (hub: string) => boolean): { points: Point[]; links: [string, string][] } {
  const points: Point[] = [{ key: CENTRE, x: 0, y: 0, fixed: true }, ...m.hubs.map((h) => ({ key: h.key, x: h.x, y: h.y }))];
  const links: [string, string][] = m.hubs.map((h) => [CENTRE, h.key]);
  for (const n of m.nodes) {
    if (!open(n.hub)) continue;
    points.push({ key: n.key, x: n.x, y: n.y });
    links.push([n.parent ?? n.hub, n.key]);
  }
  return { points, links };
}

export function useElastic(base: MapLayout, open: (hub: string) => boolean) {
  const sim = useRef<Sim>(undefined);
  const held = useRef(new Set<string>());
  const grip = useRef<{ key: string; x: number; y: number; bx: number; by: number; moved: boolean }>(undefined);
  const frame = useRef(0);
  const [pos, setPos] = useState<ReadonlyMap<string, [number, number]>>();
  const shape = JSON.stringify(world(base, open)); // rebuilds only when the drawn bodies or links change

  useEffect(() => {
    if (!sim.current) return;
    const w = world(base, open);
    sim.current = buildSim(w.points, w.links, sim.current); // keep places and speeds: a data update never jumps
  }, [shape]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const loop = () => {
    let last = performance.now();
    const tick = (now: number) => {
      const s = sim.current;
      if (!s) return;
      let left = Math.min((now - last) / 1000, 0.1); // a slow frame takes several small steps, so a weak PC is not slow motion
      last = now;
      let motion = 0;
      do { motion = step(s, Math.min(left, 1 / 60), held.current); left -= 1 / 60; } while (left > 0);
      if (settled(motion, held.current)) { sim.current = undefined; frame.current = 0; setPos(undefined); return; } // at rest: stop
      setPos(spots(s));
      frame.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(tick);
  };

  /** Starts holding a hub or node; false under reduced motion, so the caller pans the view instead. */
  const grab = (key: string, x: number, y: number): boolean => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    const at = pos?.get(key) ?? [...base.hubs, ...base.nodes].find((p) => p.key === key);
    if (at === undefined) return false;
    const [bx, by] = Array.isArray(at) ? at : [at.x, at.y];
    grip.current = { key, x, y, bx, by, moved: false };
    return true;
  };

  /** Follows the pointer while a body is held: screen pixels to view units, then turned back into map space. */
  const drag = (x: number, y: number, rect: DOMRect, view: Box, rot: number): boolean => {
    const g = grip.current;
    if (!g) return false;
    if (!g.moved && Math.hypot(x - g.x, y - g.y) < 4) return true;
    if (!g.moved) {
      g.moved = true;
      const w = world(base, open);
      sim.current = buildSim(w.points, w.links, sim.current);
      if (!frame.current) loop();
    }
    const k = Math.max(view[2] / rect.width, view[3] / rect.height); // map units per pixel (the view keeps its aspect)
    const [dx, dy] = turn((x - g.x) * k, (y - g.y) * k, -rot);
    if (sim.current) pin(sim.current, g.key, [g.bx + dx, g.by + dy], held.current);
    return true;
  };

  /** Lets go: the springs bring everything home, then the loop stops. True if a body was held. */
  const release = (): boolean => {
    const g = grip.current;
    grip.current = undefined;
    if (!g) return false;
    if (sim.current) pin(sim.current, g.key, undefined, held.current);
    return g.moved;
  };

  /** The layout with every body at its current spot (the layout itself when at rest). */
  const shift = (m: MapLayout): MapLayout => {
    if (!pos) return m;
    const at = <P extends { key: string; x: number; y: number }>(p: P): P => {
      const q = pos.get(p.key);
      return q ? { ...p, x: q[0], y: q[1] } : p;
    };
    return { ...m, hubs: m.hubs.map(at), nodes: m.nodes.map(at) };
  };

  return { grab, drag, release, shift, held: () => grip.current?.moved === true };
}
