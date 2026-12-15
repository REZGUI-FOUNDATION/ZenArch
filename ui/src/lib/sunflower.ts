// The sunflower layout of the network map (board 15/12/2026): many small children sit around their parent in a
// phyllotaxis spiral, each one turned by the golden angle from the one before, at a radius that grows with the
// square root of its index, so they fill a disc evenly instead of a line or a single ring. The first child sits
// closest to the parent. Pure and deterministic, no DOM.

/** The golden angle, in radians (about 137.5 degrees). */
export const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Spacing factor: with it, two children are never closer than two cells (checked for 2 to 40 children in the tests). */
const SPACE = 1.25;

export interface Flower {
  /** Offsets of the children from the parent, in order: the first one at angle `start`, nearest the parent. */
  spots: { x: number; y: number }[];
  /** The radius of the disc that holds the parent and every child with its cell. */
  extent: number;
}

/**
 * `n` children, each needing a disc of radius `cell`, around a parent that needs a disc of radius `own`.
 * Child i sits at radius sqrt(r0² + c²·i): r0 keeps the first child clear of the parent, c keeps neighbours apart.
 */
export function flower(n: number, cell: number, own: number, start = 0): Flower {
  if (n <= 0) return { spots: [], extent: own };
  const r0 = own + cell;
  const c = SPACE * cell;
  const spots = Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt(r0 * r0 + c * c * i);
    const a = start + i * GOLDEN;
    return { x: r * Math.cos(a), y: r * Math.sin(a) };
  });
  return { spots, extent: Math.sqrt(r0 * r0 + c * c * (n - 1)) + cell };
}
