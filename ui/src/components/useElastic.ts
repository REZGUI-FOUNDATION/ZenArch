// The elastic map (P1-078; board 14/12/2026): drag any body, the ZenArch centre included, and its links pull
// like rubber strings; the linked bodies follow, push apart when they crowd, and settle back. A dropped centre stays
// where it is dropped (board 5a, P1-085); the links to it take their new length at rest. The loop runs on
// requestAnimationFrame only while something moves and stops at rest (no idle CPU on a dual-core laptop).
// Under prefers-reduced-motion there is no simulation: a drag on a body moves the view, as on the background.
import { useEffect, useRef, useState } from "react";
import type { End } from "../lib/curve.ts";
import type { MapLayout, MapNode } from "../lib/map.ts";
import { turn } from "../lib/rotate.ts";
import type { Box } from "../lib/rotate.ts";
import { buildSim, drop, pin, settled, step } from "../lib/springs.ts";
import type { Point, Sim } from "../lib/springs.ts";

export const CENTRE = "#centre"; // never a row key (those start with s: or a:) nor a tool key

/** The bodies and links of the map as drawn: the centre (at its home, `c`), the hubs, and the nodes that are shown (open tool and containers). */
function world(m: MapLayout, seen: (n: MapNode) => boolean, c: readonly [number, number]): { points: Point[]; links: [string, string][] } {
  const points: Point[] = [{ key: CENTRE, x: c[0], y: c[1], r: 64 }, ...m.hubs.map((h) => ({ key: h.key, x: h.x, y: h.y, r: 40 }))];
  const links: [string, string][] = m.hubs.map((h) => [CENTRE, h.key]);
  for (const n of m.nodes) {
    if (!seen(n)) continue;
    points.push({ key: n.key, x: n.x, y: n.y, r: 30 });
    links.push([n.parent ?? n.hub, n.key]);
  }
  return { points, links };
}

export function useElastic(base: MapLayout, seen: (n: MapNode) => boolean) {
  const sim = useRef<Sim>(undefined);
  const held = useRef(new Set<string>());
  const grip = useRef<{ key: string; x: number; y: number; bx: number; by: number; moved: boolean }>(undefined);
  const frame = useRef(0);
  const [pos, setPos] = useState<ReadonlyMap<string, End>>();
  const [home, setHome] = useState<readonly [number, number]>([0, 0]); // where the centre rests: where it was last dropped (P1-085)
  const shape = JSON.stringify(world(base, seen, home)); // rebuilds only when the drawn bodies or links change

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // no simulation: the layout as it is
    const w = world(base, seen, home);
    const first = sim.current === undefined; // the first shape is drawn as laid out; later ones glide
    sim.current = buildSim(w.points, w.links, sim.current); // keep places and speeds: a data update never jumps
    if (!first && !frame.current) loop(); // glide to the new rest shape (an opened container blooms from its node), then stop
  }, [shape]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const draw = (s: Sim) => setPos(new Map(s.bodies.map((b) => [b.key, { x: b.x, y: b.y, vx: b.vx, vy: b.vy }])));
  const loop = () => {
    let last = performance.now();
    const tick = (now: number) => {
      const s = sim.current;
      if (!s) { frame.current = 0; return; }
      let left = Math.min((now - last) / 1000, 0.1); // a slow frame takes several small steps, so a weak PC is not slow motion
      last = now;
      let motion = 0;
      do { motion = step(s, Math.min(left, 1 / 60), held.current); left -= 1 / 60; } while (left > 0);
      if (settled(motion, held.current)) { // at rest: stop where the bodies are (their links straighten to the rest bend)
        for (const b of s.bodies) { b.vx = 0; b.vy = 0; }
        frame.current = 0;
        draw(s);
        return;
      }
      draw(s);
      frame.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(tick);
  };

  /** Starts holding a body; false under reduced motion, so the caller pans the view instead. */
  const grab = (key: string, x: number, y: number): boolean => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    const at = pos?.get(key) ?? [{ key: CENTRE, x: home[0], y: home[1] }, ...base.hubs, ...base.nodes].find((p) => p.key === key);
    if (at === undefined) return false;
    grip.current = { key, x, y, bx: at.x, by: at.y, moved: false };
    return true;
  };

  /** Follows the pointer while a body is held: screen pixels to view units, then turned back into map space. */
  const drag = (x: number, y: number, rect: DOMRect, view: Box, rot: number): boolean => {
    const g = grip.current;
    if (!g) return false;
    if (!g.moved && Math.hypot(x - g.x, y - g.y) < 4) return true;
    if (!g.moved) {
      g.moved = true;
      const w = world(base, seen, home);
      sim.current = buildSim(w.points, w.links, sim.current);
      if (!frame.current) loop();
    }
    const k = Math.max(view[2] / rect.width, view[3] / rect.height); // map units per pixel (the view keeps its aspect)
    const [dx, dy] = turn((x - g.x) * k, (y - g.y) * k, -rot);
    if (sim.current) pin(sim.current, g.key, [g.bx + dx, g.by + dy], held.current);
    return true;
  };

  /** Lets go: the body keeps the pointer's speed (a flick throws it), the springs bring everything home. True if a body was dragged. */
  const release = (): boolean => {
    const g = grip.current;
    grip.current = undefined;
    if (!g) return false;
    if (sim.current) pin(sim.current, g.key, undefined, held.current);
    if (g.moved && g.key === CENTRE && sim.current) { // the centre stays where it is dropped; the links take their new rest length
      const at = drop(sim.current, CENTRE);
      if (at !== undefined) setHome(at);
    }
    return g.moved;
  };

  /** The layout with every body at its current spot (the layout itself before the first drag). */
  const shift = (m: MapLayout): MapLayout => {
    if (!pos) return m;
    const at = <P extends { key: string; x: number; y: number }>(p: P): P => {
      const q = pos.get(p.key);
      return q ? { ...p, x: q.x, y: q.y } : p;
    };
    return { ...m, hubs: m.hubs.map(at), nodes: m.nodes.map(at) };
  };

  /** A body as a link end, with its speed (for the curve); the fallback before the first drag. */
  const end = (key: string, p: End): End => pos?.get(key) ?? p;

  return { grab, drag, release, shift, end, held: () => grip.current?.moved === true, centre: home };
}
