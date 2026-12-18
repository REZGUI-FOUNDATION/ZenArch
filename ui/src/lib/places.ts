// The phone layout (P6-005, board 16/12/2026: A): four places in a bar at the bottom. "Needs you" comes first and
// opens by default; "Inbox" is a place of its own; "More" holds every other tab. Pure: the place and the screen
// from the address, so links, the back button and a notification work the same on a phone and on a wide screen.
import { TABS } from "./prefs.ts";
import type { TabId } from "./prefs.ts";

export const PLACES = ["needs", "command", "inbox", "more"] as const;
export type PlaceId = (typeof PLACES)[number];
/** What the page shows: a tab, one of the two screens only the phone layout has, or the list of kept things (P6-122). */
export type Screen = TabId | "inbox" | "more" | "captures";

/** The phone layout starts below this width; the same line as Tailwind's `sm`. */
export const PHONE_QUERY = "(width < 40rem)";

/**
 * The screen for an address hash. On a phone the four places are always there, even when their tab is turned off,
 * and an unknown or empty address is Needs you. On a wide screen the inbox sits under the Needs-you list, so
 * `#inbox` opens that tab.
 */
export function screenOf(hash: string, tabs: readonly TabId[], phone: boolean): Screen {
  if (hash === "captures") return hash;
  const tab = tabs.find((t) => t === hash);
  if (phone) return PLACES.find((p) => p === hash) ?? tab ?? "needs";
  if (hash === "inbox" && tabs.includes("needs")) return "needs";
  return tab ?? tabs[0] ?? "settings";
}

/** The place in the bar a screen belongs to: every tab without a place of its own is under More. */
export const placeOf = (screen: Screen): PlaceId => PLACES.find((p) => p === screen) ?? "more";

/** Tabs a paired phone cannot read: their routes are not on the phone listener's list (docs/design/P6-001-phone-access.md). */
const PC_ONLY: readonly TabId[] = ["tasks", "plans", "health", "security"];

/** The tabs to offer: all of them on the PC, the readable ones on a paired phone. The phone layout never has Health (P6-109). */
export const offeredTabs = (tabs: TabId[], paired: boolean, phone = false): TabId[] => (paired ? tabs.filter((t) => !PC_ONLY.includes(t)) : phone ? tabs.filter((t) => t !== "health") : tabs);

/** A place a link opens without a tab of its own: Health, at the first level or turned off, and Sessions turned off. The list shows it while it is open. */
export const withOpen = (tabs: TabId[], open: TabId): TabId[] => (open === "health" || open === "sessions" ? TABS.filter((t) => t === open || tabs.includes(t)) : tabs);

/** The tabs listed under More, in their usual order. */
export const moreTabs = (tabs: readonly TabId[]): TabId[] => tabs.filter((t) => placeOf(t) === "more");

/** A count for a small badge: the number, or "99+". */
export const badge = (n: number): string => (n > 99 ? "99+" : String(n));
