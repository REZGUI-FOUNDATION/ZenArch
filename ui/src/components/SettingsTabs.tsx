// The list of Settings sections: roles and roving focus as in the ARIA tabs pattern. On a wide page it is a vertical list at the
// side (a settings sidebar); on a narrow one the same buttons wrap onto more rows, so there is never a horizontal scrollbar or a
// cut label. The width is the page's own (a container query), since the chat panel takes room from the page at 1366 px.
// Arrows follow the reading direction (and up and down in the list), Home and End jump. A colour change only: a person who changes
// section does it many times, and a keyboard move must feel instant.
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
    <div ref={strip} role="tablist" aria-label={t("settings.tabs.label")} onKeyDown={onKey}
      className="mt-4 flex flex-wrap gap-1 border-b border-hairline @xl:mt-0 @xl:flex-col @xl:flex-nowrap @xl:gap-0.5 @xl:border-b-0 @xl:border-e @xl:pe-3">
      {tabs.map((id) => (
        <button key={id} id={tabId(id)} type="button" role="tab" aria-selected={id === current} aria-controls={panelId(id)} tabIndex={id === current ? 0 : -1} onClick={() => onPick(id)}
          className={`-mb-px min-h-11 border-b-2 px-3 text-sm transition-colors duration-150 @xl:mb-0 @xl:w-full @xl:rounded-md @xl:border-b-0 @xl:text-start ${id === current ? "border-ink font-semibold @xl:bg-sunken" : "border-transparent text-stone hover:text-ink @xl:hover:bg-sunken/60"}`}>
          {t(`settings.tab.${id}` as Key)}
        </button>
      ))}
    </div>
  );
}
