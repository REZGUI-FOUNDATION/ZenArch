// Headquarters level (docs/ui.md): every section is a panel the user drags, reorders and keeps.
// Pure: parse a saved order safely, and move one panel. The browser stores only this order.
export const PANELS = ["map", "rows", "report", "needs", "sessions", "agents", "quota", "security", "activity"] as const;
export type PanelId = (typeof PANELS)[number];
export const LAYOUT_KEY = "zenarch.layout.v1";

/** Wide panels take the full row; the others take half of it on wide screens. */
export const WIDE: ReadonlySet<PanelId> = new Set(["map", "rows", "report", "sessions", "agents"]);

/** A saved order: unknown or repeated ids are dropped, missing panels are added at the end. */
export function parseOrder(text: string | null): PanelId[] {
  let saved: unknown = [];
  try {
    saved = JSON.parse(text ?? "[]");
  } catch {
    saved = [];
  }
  const order: PanelId[] = [];
  for (const id of Array.isArray(saved) ? saved : []) {
    const panel = PANELS.find((p) => p === id);
    if (panel && !order.includes(panel)) order.push(panel);
  }
  return [...order, ...PANELS.filter((p) => !order.includes(p))];
}

/** The order with `id` moved to `index` (clamped). The same array comes back when nothing moves. */
export function moveTo(order: readonly PanelId[], id: PanelId, index: number): PanelId[] {
  const from = order.indexOf(id);
  const to = Math.max(0, Math.min(order.length - 1, index));
  if (from < 0 || from === to) return order as PanelId[];
  const next = order.filter((p) => p !== id);
  next.splice(to, 0, id);
  return next;
}
