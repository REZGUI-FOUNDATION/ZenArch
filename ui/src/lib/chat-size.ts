// The chat in three sizes (P6-135): a round button (min), a panel beside the page (side) and the full page (full).
// Pure: which size to show, what a key does, how many replies are unread. The size is remembered in the prefs.

export const CHAT_SIZES = ["min", "side", "full"] as const;
export type ChatSize = (typeof CHAT_SIZES)[number];

/** From this width the page makes room for the side panel and is never covered; below it the panel floats over, with space above. */
export const SIDE_MIN_WIDTH = 900;

export const parseChatSize = (v: unknown): ChatSize | undefined => CHAT_SIZES.find((s) => s === v);

/** The size to show: the saved one, or the first time `side` when a model or a live chat is there, else `min`. */
export const sizeNow = (saved: ChatSize | undefined, available: boolean): ChatSize => saved ?? (available ? "side" : "min");

/**
 * The size drawn (P6-163). Below SIDE_MIN_WIDTH the side panel would cover the page and its buttons, so there it is a drawer
 * over a dimmed page, and it stays folded (`shut`) until the person opens it: at the first load, after a change of page, and
 * after a tap on the dimmed page. The saved size does not change, so a wide window keeps its panel.
 */
export const shownSize = (size: ChatSize, narrow: boolean, shut: boolean): ChatSize => (narrow && size === "side" && shut ? "min" : size);

/** Escape: out of the full page, back to the side panel; any other size stays. */
export const escapeSize = (size: ChatSize): ChatSize => (size === "full" ? "side" : size);

/** The shortcut: a hidden chat opens at the side, an open one folds into the button. */
export const toggleSize = (size: ChatSize): ChatSize => (size === "min" ? "side" : "min");

/** The expand button: side to full and full to side. */
export const expandSize = (size: ChatSize): ChatSize => (size === "full" ? "side" : "full");

/** Ctrl or Cmd with the full stop: the chat shortcut. Not with Shift or Alt. */
export function isChatKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): boolean {
  return e.key === "." && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
}

/** Replies that came after `sinceMs` (the last time the chat was in view). Only the other side's messages count. */
export function unreadSince(messages: readonly { dir: "in" | "out"; at: string }[], sinceMs: number): number {
  let n = 0;
  for (const m of messages) if (m.dir === "out" && Date.parse(m.at) > sinceMs) n++;
  return n;
}

/** The state of the dot on the button, in words for a screen reader: a chat is open, one can be started, or nothing is connected. */
export type DockState = "ready" | "start" | "off" | "down";
/** `down`: the gateway of the local model does not answer (P6-132, the live watch). */
export function dockState(a: { capable: boolean; quick: boolean; down?: boolean }): DockState {
  return a.down === true ? "down" : a.capable ? "ready" : a.quick ? "start" : "off";
}
