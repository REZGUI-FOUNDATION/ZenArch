// Rotation of the network map (P1-073), pure geometry. The map content turns around the ZenArch centre
// (0, 0) inside the SVG; the viewBox stays in screen orientation, so pan and wheel zoom keep working with
// screen deltas. Turning by `d` also turns the view centre around (0, 0) by `d`, so the spot in the middle
// of the screen stays put, as on a street map. Angles are in degrees, clockwise on screen. No DOM here.

export type Box = [number, number, number, number];

const RAD = Math.PI / 180;

/** Keeps an angle in (-180, 180]. */
export function norm(deg: number): number {
  const a = ((((deg + 180) % 360) + 360) % 360) - 180;
  return a === -180 ? 180 : a;
}

/** Turns a point around (0, 0) by `deg`, clockwise on screen (SVG y grows down). */
export function turn(x: number, y: number, deg: number): [number, number] {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return [x * c - y * s, x * s + y * c];
}

/** The angle of (x, y) seen from (cx, cy), in degrees. */
export function angleAt(cx: number, cy: number, x: number, y: number): number {
  return Math.atan2(y - cy, x - cx) / RAD;
}

/** The view after the content turns by `deg`: same size, its centre turned with the content. */
export function turnView([x, y, w, h]: Box, deg: number): Box {
  const [cx, cy] = turn(x + w / 2, y + h / 2, deg);
  return [cx - w / 2, cy - h / 2, w, h];
}

/** The smallest screen box that holds `box` once the content is turned by `deg` (for "fit"). */
export function turnedBox(box: { x: number; y: number; w: number; h: number }, deg: number): Box {
  const corners = ([[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]] as const).map(([px, py]) => turn(px, py, deg));
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}

/** The turn still to apply at time `t` (0..1) of the "back to north" animation from `from`, eased out. */
export function northAt(from: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return norm(from) * Math.pow(1 - k, 3);
}
