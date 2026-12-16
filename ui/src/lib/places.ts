// The phone layout (P6-005, board 16/12/2026: A): four places in a bar at the bottom. "Needs you" comes first and
// opens by default; "Inbox" is a place of its own; "More" holds every other tab. Pure: the place and the screen
// from the address, so links, the back button and a notification work the same on a phone and on a wide screen.
import type { TabId } from "./prefs.ts";

export const PLACES = ["needs", "command", "inbox", "more"] as const;
export type PlaceId = (typeof PLACES)[number];
/** What the page shows: a tab, or one of the two screens only the phone layout has. */
export type Screen = TabId | "inbox" | "more";

/** The phone layout starts below this width; the same line as Tailwind's `sm`. */
export const PHONE_QUERY = "(width < 40rem)";

/**
 * The screen for an address hash. On a phone the four places are always there, even when their tab is turned off,
 * and an unknown or empty address is Needs you. On a wide screen the inbox sits under the Needs-you list, so
 * `#inbox` opens that tab.
 */
export function screenOf(hash: string, tabs: readonly TabId[], phone: boolean): Screen {
  const tab = tabs.find((t) => t === hash);
  if (phone) return PLACES.find((p) => p === hash) ?? tab ?? "needs";
  if (hash === "inbox" && tabs.includes("needs")) return "needs";
  return tab ?? tabs[0] ?? "settings";
}

/** The place in the bar a screen belongs to: every tab without a place of its own is under More. */
export const placeOf = (screen: Screen): PlaceId => PLACES.find((p) => p === screen) ?? "more";

/** The tabs listed under More, in their usual order. */
export const moreTabs = (tabs: readonly TabId[]): TabId[] => tabs.filter((t) => placeOf(t) === "more");

/** A count for a small badge: the number, or "99+". */
export const badge = (n: number): string => (n > 99 ? "99+" : String(n));
