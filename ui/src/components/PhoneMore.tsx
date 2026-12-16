// "More" on the phone (P6-005): every other tab as a full-width row, then the view level, the theme, the language,
// the mode switch and the problem report. The same controls and the same preferences as the wide screen.
import { ChevronRight, Paperclip, Search } from "lucide-react";
import type { SetPrefs } from "../hooks/usePrefs.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { moreTabs } from "../lib/places.ts";
import type { Level, Prefs, TabId, Theme } from "../lib/prefs.ts";
import { ModeSwitch } from "./ModeSwitch.tsx";
import { ReportProblem } from "./ReportProblem.tsx";
import { Choice } from "./Settings.tsx";
import { TAB_ICON } from "./Sidebar.tsx";

const row = "flex min-h-14 w-full items-center gap-3 px-4 text-start active:bg-sunken";

interface Props { tabs: TabId[]; counts: Partial<Record<TabId, number>>; prefs: Prefs; set: SetPrefs; onJump: () => void; /** This is a paired phone, not the PC's own page. */ paired: boolean; t: T }

export function PhoneMore({ tabs, counts, prefs, set, onJump, paired, t }: Props) {
  return (
    <div className="py-4">
      <nav aria-label={t("places.sections")} className="-mx-4 border-y border-hairline bg-raised">
        <ul className="divide-y divide-hairline">
          {moreTabs(tabs).map((id) => {
            const Icon = TAB_ICON[id];
            const n = counts[id] ?? 0;
            return (
              <li key={id}>
                <a href={`#${id}`} className={row}>
                  <Icon size={20} strokeWidth={1.75} className="shrink-0 text-stone" aria-hidden />{t(`tab.${id}` as Key)}
                  {n > 0 && <span className="ms-auto text-sm text-stone tabular-nums">{n}</span>}
                  <ChevronRight size={18} className={`shrink-0 text-stone rtl:rotate-180 ${n > 0 ? "" : "ms-auto"}`} aria-hidden />
                </a>
              </li>
            );
          })}
          <li><a href="#captures" className={row}><Paperclip size={20} strokeWidth={1.75} className="shrink-0 text-stone" aria-hidden />{t("tab.captures")}<ChevronRight size={18} className="ms-auto shrink-0 text-stone rtl:rotate-180" aria-hidden /></a></li>
          <li><button type="button" onClick={onJump} className={row}><Search size={20} strokeWidth={1.75} className="shrink-0 text-stone" aria-hidden />{t("jump.title")}</button></li>
        </ul>
      </nav>
      <Choice<Level> legend={t("level.label")} value={prefs.level} onPick={(level) => set({ level })}
        options={[["seat", t("level.seat")], ["ops", t("level.ops")], ["hq", t("level.hq")]]} />
      <Choice<Theme> legend={t("settings.theme")} value={prefs.theme} onPick={(theme) => set({ theme })}
        options={[["system", t("settings.system")], ["light", t("settings.light")], ["dark", t("settings.dark")]]} />
      <Choice<Lang | "auto"> legend={t("settings.language")} value={prefs.lang ?? "auto"} onPick={(v) => set({ lang: v === "auto" ? undefined : v })}
        options={[["auto", t("settings.browser")], ["en", "English"], ["ar", "العربية"]]} />
      <div className="flex flex-wrap items-center justify-between gap-3 py-5">
        {paired ? <p className="text-sm text-stone">{t("places.onPc")}</p> : <ModeSwitch t={t} />}
        <ReportProblem t={t} className="flex min-h-11 items-center text-sm underline underline-offset-2" />
      </div>
    </div>
  );
}
