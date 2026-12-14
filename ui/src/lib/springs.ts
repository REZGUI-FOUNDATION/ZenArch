// The elastic network map (P1-078; the map drives it from components/useElastic.ts): every link is a spring and every node is tied to its layout spot by a
// softer one, like rubber strings tied to balls. Dragging a node pulls its links; the linked nodes follow,
// then everything settles back to the layout. Our own small spring and damping simulation. Pure, no DOM:
// the map runs `step` on requestAnimationFrame only while `settled` is false, so an idle map costs no CPU.

export interface Body { key: string; x: number; y: number; vx: number; vy: number; hx: number; hy: number; fixed: boolean }
export interface Spring { a: number; b: number; rest: number }
export interface Sim { bodies: Body[]; springs: Spring[]; index: Map<string, number> }
export interface Point { key: string; x: number; y: number; fixed?: boolean }

/** Stiffness of a link, of the tie to the layout spot, and the damping, per second. */
export const LINK = 90;
export const HOME = 40; // with DAMP, a light bounce that settles fast (a crisp dashboard, not a toy)
export const DAMP = 9;
/** Under this total motion (map units) the map is at rest and the loop stops. */
export const REST = 0.5;

/**
 * A simulation over the given points (at their layout spots) and links (pairs of keys; a link to an unknown key
 * is left out). Bodies that exist in `prev` keep their place and speed, so a data update never makes the map jump.
 */
export function buildSim(points: readonly Point[], links: readonly (readonly [string, string])[], prev?: Sim): Sim {
  const index = new Map<string, number>();
  const bodies = points.map((p, i): Body => {
    index.set(p.key, i);
    const old = prev?.bodies[prev.index.get(p.key) ?? -1];
    return { key: p.key, x: old?.x ?? p.x, y: old?.y ?? p.y, vx: old?.vx ?? 0, vy: old?.vy ?? 0, hx: p.x, hy: p.y, fixed: p.fixed === true };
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
  b.vx = 0; // held still at the pointer; the springs do the rest on release
  b.vy = 0;
  b.x = at[0];
  b.y = at[1];
  return true;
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
  let motion = 0;
  sim.bodies.forEach((b, i) => {
    if (b.fixed || held.has(b.key)) {
      if (b.fixed) { b.x = b.hx; b.y = b.hy; b.vx = 0; b.vy = 0; }
      if (held.has(b.key)) motion += Math.hypot(b.x - b.hx, b.y - b.hy) + 1; // a held body keeps the loop alive
      return;
    }
    b.vx += (fx[i] ?? 0) * h;
    b.vy += (fy[i] ?? 0) * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
    motion += Math.hypot(b.vx, b.vy) * h + Math.hypot(b.x - b.hx, b.y - b.hy);
  });
  return motion;
}

/** True when nothing is held and the total motion is under REST: snap home and stop the loop. */
export const settled = (motion: number, held: ReadonlySet<string>): boolean => held.size === 0 && motion < REST;

/** Where each body is now, by key (for drawing). */
export const spots = (sim: Sim): Map<string, [number, number]> => new Map(sim.bodies.map((b) => [b.key, [b.x, b.y]]));
