// Mute and pin sessions (kept in this browser). Muted: out of Needs you, alerts and sound. Pinned: at the top. Pure.
import type { Ask } from "./needs.ts";

export const MAX_IDS = 200;

/** What the screens need: the two lists and the two toggles. */
export interface Pins {
  muted: readonly string[];
  pinned: readonly string[];
  onMute: (session: string) => void;
  onPin: (session: string) => void;
}

/** A stored list of session ids: strings only, no repeats, at most 200. */
export function parseIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((x): x is string => typeof x === "string" && x !== ""))].slice(0, MAX_IDS);
}

/** Add the id, or remove it when present. A full list drops its oldest entry. */
export function toggleId(list: readonly string[], id: string): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  return [...list, id].slice(-MAX_IDS);
}

/** Split the asks into those to show and the muted ones (only a session's ask can be muted). */
export function splitMuted(asks: Ask[], muted: readonly string[]): { shown: Ask[]; muted: Ask[] } {
  const hide = (a: Ask) => a.item !== undefined && muted.includes(a.item.session);
  return { shown: asks.filter((a) => !hide(a)), muted: asks.filter(hide) };
}

/** Pinned sessions first; every other order stays as it was. */
export function pinFirst<T>(items: T[], pinned: readonly string[], sessionOf: (x: T) => string | undefined): T[] {
  const is = (x: T) => { const s = sessionOf(x); return s !== undefined && pinned.includes(s); };
  return [...items.filter(is), ...items.filter((x) => !is(x))];
}
