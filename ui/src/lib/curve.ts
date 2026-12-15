// Flexible links of the network map (board 14/12/2026): each link is a quadratic curve, not a straight
// segment. At rest it bends gently to one side; in motion its middle trails behind its moving ends, driven by
// their spring speed, so the network looks like elastic strings. Pure, no DOM.
// P1-084 (board note): the links looked nearly straight. The rest bend is deeper, each link bends to its own side
// (`side`, from its key, so neighbours do not all swirl one way), and the middle trails further in motion.

/** The rest bend, as a share of the link length (0 is straight). */
export const BEND = 0.17;
/** Seconds of motion the middle of a link trails behind its ends. */
export const LAG = 0.11;
/** The trail never pulls the middle further than this share of the link length. */
export const SWAY = 0.5;

/** The side a link bends to at rest, 1 or -1, from its key: stable, and mixed among neighbours. */
export function side(key: string): 1 | -1 {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return (h & 1) === 0 ? 1 : -1;
}

/** One end of a link: where it is, and how fast it moves (map units per second). */
export interface End { x: number; y: number; vx?: number; vy?: number }

/** The control point of the curve from a to b. */
export function control(a: End, b: End, bend = BEND): [number, number] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let ox = (-((a.vx ?? 0) + (b.vx ?? 0)) / 2) * LAG;
  let oy = (-((a.vy ?? 0) + (b.vy ?? 0)) / 2) * LAG;
  const o = Math.hypot(ox, oy);
  const cap = Math.hypot(dx, dy) * SWAY;
  if (o > cap) { ox *= cap / o; oy *= cap / o; }
  return [(a.x + b.x) / 2 - dy * bend + ox, (a.y + b.y) / 2 + dx * bend + oy];
}

const r = (n: number) => Math.round(n * 10) / 10;

/** The SVG path of the link from a to b. */
export function curve(a: End, b: End, bend = BEND): string {
  const [cx, cy] = control(a, b, bend);
  return `M${r(a.x)} ${r(a.y)}Q${r(cx)} ${r(cy)} ${r(b.x)} ${r(b.y)}`;
}

/** The point halfway along the curve (for a badge on the link). */
export function middle(a: End, b: End, bend = BEND): [number, number] {
  const [cx, cy] = control(a, b, bend);
  return [(a.x + 2 * cx + b.x) / 4, (a.y + 2 * cy + b.y) / 4];
}
