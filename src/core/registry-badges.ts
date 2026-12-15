// The adoption path badges of the plugin registry (task P8-044, design docs/design/P8-040-registry.md).
// Pure: read from the index, never computed from use. ZenArch counts nothing (rule 5), so no badge comes
// from installs. A badge belongs to one version: the newest version shows its own badge, never an older one's.

import type { BADGES, RegistryEntry, RegistryIndex } from "./registry-index.ts";
import { compareVersions } from "./update.ts";

export type Badge = (typeof BADGES)[number];

/** What each badge means and who sets it, as the screen shows it. */
export const BADGE_INFO: Readonly<Record<Badge, { rank: number; label: string; setBy: string; means: string }>> = Object.freeze({
  community: { rank: 0, label: "Community", setBy: "anyone, by pull request", means: "Listed, nothing more." },
  checked: { rank: 1, label: "Checked", setBy: "a maintainer, after the plugin check and a license read", means: "The check passed for this exact file (sha256)." },
  recommended: { rank: 2, label: "Recommended", setBy: "a maintainer, from signals in the open (stars, issues, requests)", means: "Checked, and asked for. Never from install counts: ZenArch counts nothing." },
  official: { rank: 3, label: "Official", setBy: "the project, with the author's consent", means: "Maintained in the ZenArch repository under MIT, author credited." },
});

export interface ShownBadge { badge: Badge; note?: string }

/** The badge an entry shows. An official badge needs the MIT license; without it the entry shows community. */
export function badgeOf(entry: RegistryEntry): ShownBadge {
  if (entry.badge === "official" && entry.license !== "MIT") return { badge: "community", note: "an official badge needs the MIT license" };
  return { badge: entry.badge };
}

/** True when the entry's shown badge is this one or higher on the path. */
export const atLeast = (entry: RegistryEntry, min: Badge): boolean => BADGE_INFO[badgeOf(entry).badge].rank >= BADGE_INFO[min].rank;

/** The newest version of each plugin, with its own badge, sorted by name. */
export function newestByName(index: RegistryIndex): RegistryEntry[] {
  const newest = new Map<string, RegistryEntry>();
  for (const e of index.entries) {
    const known = newest.get(e.name);
    if (known === undefined || compareVersions(e.version, known.version) > 0) newest.set(e.name, e);
  }
  return [...newest.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** How many plugins of the newest versions carry each shown badge: counted from the index, never from use. */
export function badgeCounts(index: RegistryIndex): Record<Badge, number> {
  const counts: Record<Badge, number> = { community: 0, checked: 0, recommended: 0, official: 0 };
  for (const e of newestByName(index)) counts[badgeOf(e).badge]++;
  return counts;
}
