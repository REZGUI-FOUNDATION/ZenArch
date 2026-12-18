// The tab strip of Settings: roles and roving focus as in the ARIA tabs pattern. Arrow keys follow the reading direction
// (right to left in Arabic), Home and End jump. A tab opens on focus-and-Enter or click; the strip scrolls on a narrow screen.
// No motion beyond a colour change: a person who changes tab does it many times, and a keyboard move must feel instant.
import { useRef } from "react";
import { moveTab } from "../lib/settings-tabs.ts";
import type { SettingsTab } from "../lib/settings-tabs.ts";
import type { Key, T } from "../lib/i18n.ts";

export const tabId = (id: SettingsTab): string => `settings-tab-${id}`;
export const panelId = (id: SettingsTab): string => `settings-panel-${id}`;

export function SettingsTabs({ tabs, current, onPick, t }: { tabs: readonly SettingsTab[]; current: SettingsTab; onPick: (id: SettingsTab) => void; t: T }) {
  const strip = useRef<HTMLDivElement>(null);
  const onKey = (e: React.KeyboardEvent): void => {
    const rtl = strip.current !== null && getComputedStyle(strip.current).direction === "rtl";
    const next = moveTab(tabs, current, e.key, rtl);
    if (next === undefined) return;
    e.preventDefault();
    onPick(next);
    document.getElementById(tabId(next))?.focus();
  };
  return (
    <div ref={strip} role="tablist" aria-label={t("settings.tabs.label")} onKeyDown={onKey} className="mt-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-hairline [scrollbar-width:thin]">
      {tabs.map((id) => (
        <button key={id} id={tabId(id)} type="button" role="tab" aria-selected={id === current} aria-controls={panelId(id)} tabIndex={id === current ? 0 : -1} onClick={() => onPick(id)}
          className={`-mb-px min-h-11 shrink-0 border-b-2 px-3 text-sm whitespace-nowrap transition-colors duration-150 ${id === current ? "border-ink font-semibold" : "border-transparent text-stone hover:text-ink"}`}>
          {t(`settings.tab.${id}` as Key)}
        </button>
      ))}
    </div>
  );
}
