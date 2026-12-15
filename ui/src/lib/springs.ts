// The elastic network map (P1-078; the map drives it from components/useElastic.ts): every link is a spring and every node is tied to its layout spot by a
// softer one, like rubber strings tied to balls. Dragging a node pulls its links; the linked nodes follow,
// then everything settles back to the layout. Our own small spring and damping simulation. Pure, no DOM:
// the map runs `step` on requestAnimationFrame only while `settled` is false, so an idle map costs no CPU.
// Board 14/12/2026: the centre moves too (tied home like the rest), bodies push apart when they come closer
// than their radii (never at their layout spots, so the layout stays the rest shape), and a released body keeps
// the speed of the pointer, so a flick throws it.

export interface Body { key: string; x: number; y: number; vx: number; vy: number; hx: number; hy: number; fixed: boolean; r: number }
export interface Spring { a: number; b: number; rest: number }
export interface Sim { bodies: Body[]; springs: Spring[]; index: Map<string, number> }
/** `r`: the room a body keeps around it (map units); two bodies closer than their summed radii push apart. */
export interface Point { key: string; x: number; y: number; fixed?: boolean; r?: number }

/** Stiffness of a link, of the tie to the layout spot, and the damping, per second. */
export const LINK = 90;
export const HOME = 40; // with DAMP, a light bounce that settles fast (a crisp dashboard, not a toy)
export const DAMP = 9;
/** Stiffness of the push between two bodies that overlap. */
export const REPEL = 60;
/** The fastest throw on release (map units per second), so a wild flick stays on the map. */
export const THROW = 1500;
/** Under this total motion (map units) the map is at rest and the loop stops. */
export const REST = 0.5;

/**
 * A simulation over the given points (at their layout spots) and links (pairs of keys; a link to an unknown key
 * is left out). Bodies that exist in `prev` keep their place and speed, so a data update never makes the map jump;
 * a new body starts at the spot of the body it hangs from, at rest.
 */
export function buildSim(points: readonly Point[], links: readonly (readonly [string, string])[], prev?: Sim): Sim {
  const index = new Map<string, number>();
  const up = new Map(links.map(([a, b]) => [b, a])); // a new body starts where the body it hangs from is now (it blooms out)
  const bodies = points.map((p, i): Body => {
    index.set(p.key, i);
    const old = prev?.bodies[prev.index.get(p.key) ?? -1] ?? prev?.bodies[prev.index.get(up.get(p.key) ?? "") ?? -1];
    const own = prev?.index.has(p.key) === true;
    return { key: p.key, x: old?.x ?? p.x, y: old?.y ?? p.y, vx: own ? (old?.vx ?? 0) : 0, vy: own ? (old?.vy ?? 0) : 0, hx: p.x, hy: p.y, fixed: p.fixed === true, r: p.r ?? 0 };
  });
  const springs: Spring[] = [];
  for (const [ka, kb] of links) {
    const a = index.get(ka);
    const b = index.get(kb);
    const A = a === undefined ? undefined : bodies[a];
    const B = b === undefined ? undefined : bodies[b];
    if (a === undefined || b === undefined || A === undefined || B === undefined || a === b) continue;
    springs.push({ a, b, rest: Math.hypot(B.hx - A.hx, B.hy - A.hy) });
  }
  return { bodies, springs, index };
}

/** Holds one body at a spot (the pointer), or lets it go with `undefined`. Returns false for an unknown key. */
export function pin(sim: Sim, key: string, at: [number, number] | undefined, held: Set<string>): boolean {
  const b = sim.bodies[sim.index.get(key) ?? -1];
  if (b === undefined) return false;
  if (at === undefined) { held.delete(key); return true; }
  held.add(key);
  const speed = (v: number, d: number) => Math.max(-THROW, Math.min(THROW, 0.6 * v + 0.4 * d * 60)); // smoothed pointer speed, per frame of 1/60 s
  b.vx = speed(b.vx, at[0] - b.x); // kept for the curve of its links, and thrown on release
  b.vy = speed(b.vy, at[1] - b.y);
  b.x = at[0];
  b.y = at[1];
  return true;
}

/**
 * Drops a body where it is (board 5a, P1-085: a dragged centre stays where it is dropped): its spot becomes its new
 * home and it stops, so it never springs back nor flies on. Returns the new home, or undefined for an unknown key.
 */
export function drop(sim: Sim, key: string): [number, number] | undefined {
  const b = sim.bodies[sim.index.get(key) ?? -1];
  if (b === undefined) return undefined;
  b.hx = b.x;
  b.hy = b.y;
  b.vx = 0;
  b.vy = 0;
  return [b.x, b.y];
}

/** Moves the simulation by `dt` seconds (capped, so a slow frame never blows it up). Returns the total motion. */
export function step(sim: Sim, dt: number, held: ReadonlySet<string> = new Set()): number {
  const h = Math.min(Math.max(dt, 0), 1 / 30);
  const fx = sim.bodies.map((b) => HOME * (b.hx - b.x) - DAMP * b.vx);
  const fy = sim.bodies.map((b) => HOME * (b.hy - b.y) - DAMP * b.vy);
  for (const s of sim.springs) {
    const A = sim.bodies[s.a];
    const B = sim.bodies[s.b];
    if (A === undefined || B === undefined) continue;
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const d = Math.hypot(dx, dy) || 1;
    const f = (LINK * (d - s.rest)) / d;
    fx[s.a] = (fx[s.a] ?? 0) + f * dx;
    fy[s.a] = (fy[s.a] ?? 0) + f * dy;
    fx[s.b] = (fx[s.b] ?? 0) - f * dx;
    fy[s.b] = (fy[s.b] ?? 0) - f * dy;
  }
  repel(sim.bodies, fx, fy);
  let motion = 0;
  sim.bodies.forEach((b, i) => {
    if (b.fixed || held.has(b.key)) {
      if (b.fixed) { b.x = b.hx; b.y = b.hy; b.vx = 0; b.vy = 0; }
      if (held.has(b.key)) { motion += 1; b.vx *= 0.8; b.vy *= 0.8; } // a held body keeps the loop alive; its speed fades when the pointer stops
      return;
    }
    const ax = fx[i] ?? 0;
    const ay = fy[i] ?? 0;
    b.vx += ax * h;
    b.vy += ay * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
    motion += Math.hypot(b.vx, b.vy) * h + Math.hypot(ax, ay) / HOME; // the step it moved, plus how far it is from where its forces balance
  });
  return motion;
}

/** Adds the push between every two bodies closer than their summed radii (a few dozen bodies: cheap). */
export function repel(bodies: readonly Body[], fx: number[], fy: number[]): void {
  for (let i = 0; i < bodies.length; i++) {
    const A = bodies[i];
    if (A === undefined || !A.r) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      const B = bodies[j];
      if (B === undefined || !B.r) continue;
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const room = A.r + B.r;
      if (Math.abs(dx) >= room || Math.abs(dy) >= room) continue;
      const d = Math.hypot(dx, dy);
      if (d >= room) continue;
      const [ux, uy] = d > 1e-6 ? [dx / d, dy / d] : [Math.cos(i + j), Math.sin(i + j)]; // two bodies on one spot part in a fixed direction
      const f = REPEL * (room - d);
      fx[i] = (fx[i] ?? 0) - f * ux;
      fy[i] = (fy[i] ?? 0) - f * uy;
      fx[j] = (fx[j] ?? 0) + f * ux;
      fy[j] = (fy[j] ?? 0) + f * uy;
    }
  }
}

/** True when nothing is held and the total motion is under REST: stop the loop where the bodies are. */
export const settled = (motion: number, held: ReadonlySet<string>): boolean => held.size === 0 && motion < REST;

/** Where each body is now, by key (for drawing). */
export const spots = (sim: Sim): Map<string, [number, number]> => new Map(sim.bodies.map((b) => [b.key, [b.x, b.y]]));
