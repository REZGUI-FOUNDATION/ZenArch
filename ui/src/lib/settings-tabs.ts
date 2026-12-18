// The sub-tabs of the Settings page (board trial 18/12/2026): one topic each, so the page is no longer one long list.
// Pure, no DOM. A tab that has no card on this screen (the PC-only ones on a phone) is not offered.

export const SETTINGS_TABS = ["general", "assistant", "agents", "policy", "notify", "system"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** These hold cards that exist on the PC only. */
const PC_ONLY: readonly SettingsTab[] = ["assistant", "agents", "policy"];

export const settingsTabs = (pc: boolean): SettingsTab[] => SETTINGS_TABS.filter((t) => pc || !PC_ONLY.includes(t));

/** The tab to open: the share card asked for (from Health), else the saved one if it is offered, else the first. */
export function openTab(saved: SettingsTab | undefined, pc: boolean, wantsShare: boolean): SettingsTab {
  const offered = settingsTabs(pc);
  if (wantsShare && pc) return "system";
  return saved !== undefined && offered.includes(saved) ? saved : offered[0]!;
}

/** The tab a key moves to (arrows by reading direction, up and down for the vertical list, Home, End), or undefined for any other key. */
export function moveTab(tabs: readonly SettingsTab[], current: SettingsTab, key: string, rtl: boolean): SettingsTab | undefined {
  const at = tabs.indexOf(current);
  if (at < 0) return undefined;
  const step = key === "ArrowRight" ? (rtl ? -1 : 1) : key === "ArrowLeft" ? (rtl ? 1 : -1) : key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  if (key === "Home") return tabs[0];
  if (key === "End") return tabs.at(-1);
  return step === 0 ? undefined : tabs[(at + step + tabs.length) % tabs.length];
}
