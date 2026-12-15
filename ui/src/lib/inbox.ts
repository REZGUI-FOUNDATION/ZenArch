// The Needs-you tab (P2-041, board decision 1 of 15/12/2026): permission requests and waiting sessions in one
// list, oldest first, and which entry stays selected when the list changes. Pure, no DOM.
import type { Ask } from "./needs.ts";
import type { Decision } from "./decisions.ts";

/** One line of the list: a permission request (answered here) or another ask (answered in its session). */
export type Entry =
  | { type: "decision"; key: string; waitMs?: number; d: Decision }
  | { type: "ask"; key: string; waitMs?: number; ask: Ask };

/**
 * Decisions and asks in one list, the longest wait first; an entry with no known wait (a company approval)
 * goes last. Ties go by key, so the same input gives the same order. `waitOf` gives an ask's wait in ms.
 */
export function inbox(decisions: readonly Decision[], asks: readonly Ask[], now: number, waitOf: (a: Ask) => number | undefined): Entry[] {
  const entries: Entry[] = [
    ...decisions.map((d): Entry => {
      const since = Date.parse(d.ts);
      return Number.isFinite(since) ? { type: "decision", key: `d:${d.id}`, waitMs: Math.max(0, now - since), d } : { type: "decision", key: `d:${d.id}`, d };
    }),
    ...asks.map((ask): Entry => {
      const w = waitOf(ask);
      return w === undefined ? { type: "ask", key: ask.key, ask } : { type: "ask", key: ask.key, waitMs: w, ask };
    }),
  ];
  return entries.sort((a, b) => (b.waitMs ?? -1) - (a.waitMs ?? -1) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * The entry to select after the list changed: the same one while it is there; when it left (answered), the one
 * that took its place, so "answer, answer, answer" walks down the list; else the first.
 */
export function follow(before: readonly Entry[], after: readonly Entry[], key: string | undefined): string | undefined {
  if (after.length === 0) return undefined;
  if (key !== undefined && after.some((e) => e.key === key)) return key;
  const gone = key === undefined ? -1 : before.findIndex((e) => e.key === key);
  const left = new Set(after.map((e) => e.key));
  // The first entry after the gone one that is still in the list.
  for (let i = gone + 1; gone >= 0 && i < before.length; i++) {
    const k = before[i]?.key;
    if (k !== undefined && left.has(k)) return k;
  }
  return gone >= 0 ? after[after.length - 1]?.key : after[0]?.key;
}

/** The key of the entry `step` places from `key` (1 is the next one), staying inside the list. */
export function stepFrom(list: readonly Entry[], key: string | undefined, step: number): string | undefined {
  if (list.length === 0) return undefined;
  const at = list.findIndex((e) => e.key === key);
  const i = Math.min(list.length - 1, Math.max(0, (at < 0 ? 0 : at + step)));
  return list[i]?.key;
}

/** The browser tab's title (P2-042): the open decisions first, so they show in a row of tabs, then the page. */
export function pageTitle(open: number, page: string): string {
  return `${open > 0 ? `(${open}) ` : ""}${page} · ZenArch`;
}

export type InboxKey = "next" | "prev" | "allow" | "deny";

/**
 * The single keys of the Needs-you tab (P2-043): J or ↓ next, K or ↑ previous, A allow, D deny (opens the note).
 * Nothing with Ctrl, Cmd or Alt, and nothing while the person types or a dialog is open.
 */
export function inboxKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }, typing: boolean, modal: boolean): InboxKey | undefined {
  if (typing || modal || e.ctrlKey || e.metaKey || e.altKey) return undefined;
  switch (e.key) {
    case "j": case "J": case "ArrowDown": return "next";
    case "k": case "K": case "ArrowUp": return "prev";
    case "a": case "A": return "allow";
    case "d": case "D": return "deny";
    default: return undefined;
  }
}
