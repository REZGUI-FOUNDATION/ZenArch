// Readable map at the fit zoom (P1-083). When the whole map is fit into a small panel, one map unit is less than
// one pixel and the nodes and their labels shrink with it. The glyphs and the names then grow back (`grow`), so a
// node and its name keep a readable size on screen, and `keepLabels` drops the names that would overlap a louder
// name or another node (the name stays in the node's title and accessible label). Positions never change: only the
// drawing grows. Pure, no DOM.

/** The glyphs never grow past this, so nodes 80 units apart never touch. */
export const MAX_GLYPH = 1.6;
/** Names grow a little more than glyphs, so they stay near 10 px on screen even on a phone; the overlaps are dropped. */
export const MAX_TEXT = 4;

/** How much glyphs and names grow at `upp` map units per screen pixel: 1 at one pixel per unit or more. */
export function grow(upp: number): { glyph: number; text: number } {
  if (!Number.isFinite(upp) || upp <= 1) return { glyph: 1, text: 1 };
  const k = Math.round(upp * 100) / 100;
  return { glyph: Math.min(MAX_GLYPH, k), text: Math.min(MAX_TEXT, k) };
}

/** Map units per screen pixel for a view box shown in a panel of `w` by `h` pixels (SVG "meet": the larger ratio). */
export function unitsPerPixel(view: readonly number[], w: number, h: number): number {
  const vw = view[2] ?? 0;
  const vh = view[3] ?? 0;
  if (w <= 0 || h <= 0 || vw <= 0 || vh <= 0) return 1;
  return Math.max(vw / w, vh / h);
}

/** Where a name sits under its glyph: below the grown glyph (`bottom`), then the grown gap to the baseline. */
export const labelY = (bottom: number, gap: number, glyph: number, text: number) => Math.round((bottom * glyph + gap * text) * 10) / 10;

/** A box centred on (x, y), w by h map units. Lower rank is louder (kept first); `solid` boxes (glyphs, tool names) are always kept. */
export interface Spot { key: string; x: number; y: number; w: number; h: number; rank: number; solid?: boolean }

/** A label's box: a rough width (semibold Inter is near 0.62 em per character, measured in the demo) and its line height. */
export const textBox = (key: string, x: number, y: number, text: string, size: number, rank: number): Spot =>
  ({ key, x, y: y - size * 0.35, w: text.length * size * 0.62, h: size * 1.15, rank });

const hit = (a: Spot, b: Spot) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

/**
 * The keys to draw: every solid box, then the loudest label, then each one that overlaps nothing kept. The same boxes give the same answer in any order (ties go by key).
 */
export function keepLabels(spots: readonly Spot[]): Set<string> {
  const kept: Spot[] = spots.filter((s) => s.solid);
  const order = spots.filter((s) => !s.solid).sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const names = new Set(kept.map((s) => s.key));
  for (const s of order) {
    if (kept.some((k) => hit(k, s))) continue;
    kept.push(s);
    names.add(s.key);
  }
  return names;
}
