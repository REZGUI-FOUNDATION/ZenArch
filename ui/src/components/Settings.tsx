// Settings (phase 1): language with full right-to-left Arabic, and the theme. Stored in this browser only.
import type { Lang, T } from "../lib/i18n.ts";
import type { Health } from "../lib/health.ts";
import type { SetPrefs } from "../hooks/usePrefs.ts";
import { useState } from "react";
import { openConnect } from "../lib/connect-call.ts";
import { openTab, settingsTabs } from "../lib/settings-tabs.ts";
import type { SettingsTab } from "../lib/settings-tabs.ts";
import { peekWanted } from "../lib/share.ts";
import { peekAgentsTab } from "../lib/opt-in.ts";
import { panelId, SettingsTabs, tabId } from "./SettingsTabs.tsx";
import { ASSISTANTS, hiddenAtLevel, TABS } from "../lib/prefs.ts";
import { offeredTabs } from "../lib/places.ts";
import { postMode } from "../lib/update.ts";
import type { UpdateInfo, UpdateMode } from "../lib/update.ts";
import type { Assistant, Prefs, Theme } from "../lib/prefs.ts";
import { AdapterLevels } from "./AdapterLevels.tsx";
import { BudgetsCard } from "./BudgetsCard.tsx";
import { ConnectClaude } from "./ConnectClaude.tsx";
import { ClearUploads } from "./ClearUploads.tsx";
import { GuardianSetting } from "./GuardianSetting.tsx";
import { AgentsReposCard } from "./AgentsReposCard.tsx";
import { LeadCapSetting } from "./LeadCapSetting.tsx";
import { LocalModelCard } from "./LocalModelCard.tsx";
import { PolicyLists } from "./PolicyLists.tsx";
import { PhoneCard } from "./PhoneCard.tsx";
import { PolicyCard } from "./PolicyCard.tsx";
import { PushSetting } from "./PushSetting.tsx";
import { QuietSetting } from "./QuietSetting.tsx";
import type { Quiet } from "../lib/quiet.ts";
import { TrustedCard } from "./TrustedCard.tsx";
import { VoiceSetting } from "./VoiceSetting.tsx";
import { beep } from "../lib/sound.ts";
import { ReportProblem } from "./ReportProblem.tsx";
import { InstallWizard } from "./InstallWizard.tsx";
import { sensorsInstalled } from "../lib/wizard.ts";
import { ShareSetting } from "./ShareSetting.tsx";

export function Choice<V extends string>({ legend, value, options, onPick, bare, named }: { legend: string; value: V; options: [V, string][]; onPick: (v: V) => void; bare?: boolean; /** A heading above already shows the legend: say it to a screen reader only. */ named?: boolean }) {
  return (
    <fieldset className={bare ? "" : "border-b border-hairline py-5"}>
      <legend className={named ? "sr-only" : "float-start w-48 pe-4 font-semibold max-sm:w-full max-sm:pb-2"}>{legend}</legend>
      <div className="flex flex-wrap gap-2 max-sm:clear-both">
        {options.map(([v, label]) => (
          <label key={v} className={`flex cursor-pointer items-center rounded-md border max-sm:min-h-11 px-3 py-1.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-torii ${v === value ? "border-ink bg-ink text-paper" : "border-strong hover:border-ink"}`}>
            <input type="radio" className="sr-only" checked={v === value} onChange={() => onPick(v)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Settings({ prefs, set, t, lang, health, onHealth, onKeys, update, onUpdate, quiet, onQuiet, on }: { lang: Lang; /** Not on the phone layout, so the part that needs it shows nothing there. */ health: Health | undefined; onHealth: (h: Partial<Health>) => void; /** Where this page runs; undefined until the server answered. A paired phone gets only what it can use (P6-121). */ on: "pc" | "phone" | undefined; prefs: Prefs; set: SetPrefs; t: T; onKeys: () => void; update?: UpdateInfo | undefined; onUpdate?: () => void; quiet: Quiet; onQuiet: (q: Quiet) => void }) {
  const [saveFailed, setSaveFailed] = useState(false);
  const pickUpdate = (mode: UpdateMode) => void postMode(mode).then((r) => { setSaveFailed(!r.ok); if (r.ok) onUpdate?.(); });
  const pickLang = (v: Lang | "auto") => set(v === "auto" ? { lang: undefined } : { lang: v });
  const pc = on === "pc";
  const tabs = settingsTabs(pc);
  const [picked, setPicked] = useState<SettingsTab | undefined>(() => (peekWanted() ? "system" : peekAgentsTab() ? "agents" : prefs.settingsTab));
  const tab = openTab(picked, pc, false);
  const hidden = hiddenAtLevel(prefs.level, prefs.tabsOff);
  const pick = (id: SettingsTab): void => { setPicked(id); set({ settingsTab: id }); };
  return (
    <section aria-labelledby="settings-title" className="@container max-w-5xl py-6">
      <h1 id="settings-title" className="text-2xl font-semibold">{t("tab.settings")}</h1>
      <p className="mt-1 text-sm text-stone">{t("settings.local")}</p>
      {on === "phone" && <p className="mt-1 text-sm">{t("settings.onPc")}</p>}
      <div className="@xl:mt-4 @xl:grid @xl:grid-cols-[11rem_minmax(0,1fr)] @xl:gap-6">
      <SettingsTabs tabs={tabs} current={tab} onPick={pick} t={t} />
      <div role="tabpanel" id={panelId(tab)} aria-labelledby={tabId(tab)} tabIndex={0} className="min-w-0 outline-offset-4">
      {tab === "general" && <>
      <Choice legend={t("settings.language")} value={prefs.lang ?? "auto"} onPick={pickLang}
        options={[["auto", t("settings.browser")], ["en", "English"], ["ar", "العربية"]]} />
      <Choice<Theme> legend={t("settings.theme")} value={prefs.theme} onPick={(theme) => set({ theme })}
        options={[["system", t("settings.system")], ["light", t("settings.light")], ["dark", t("settings.dark")]]} />
      <fieldset className="border-b border-hairline py-5">
        <legend className="float-start w-48 pe-4 font-semibold">{t("settings.tabs")}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {offeredTabs(TABS.filter((id) => id !== "settings"), on === "phone").map((id) => (
            <label key={id} className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-ink" checked={!prefs.tabsOff.includes(id)}
                onChange={(e) => set({ tabsOff: e.target.checked ? prefs.tabsOff.filter((x) => x !== id) : [...prefs.tabsOff, id] })} />
              {t(`tab.${id}`)}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone">{t("settings.tabsHint")}</p>
        {hidden !== undefined && on !== "phone" && <p className="mt-1 text-xs text-stone">{t("settings.tabsLevel", { level: t(`level.${prefs.level}`), tabs: hidden.tabs.map((id) => t(`tab.${id}`)).join(lang === "ar" ? "، " : ", "), from: t(`level.${hidden.from}`) })}</p>}
      </fieldset>
      <div className="border-b border-hairline py-5">
        <button type="button" disabled={prefs.muted.length + prefs.pinned.length === 0} onClick={() => set({ muted: [], pinned: [] })}
          className="rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:opacity-50">{t("pins.reset")}</button>
        <p className="mt-2 text-xs text-stone">{t("pins.resetHint", { m: prefs.muted.length, p: prefs.pinned.length })}</p>
      </div>
      {pc && <VoiceSetting t={t} on={prefs.voice} onChange={(voice) => set({ voice })} />}
      </>}
      {tab === "assistant" && <>
      <Choice<Assistant | ""> legend={t("settings.assistant")} value={prefs.assistant ?? ""} onPick={(a) => { if (a) set({ assistant: a }); }}
        options={ASSISTANTS.map((a): [Assistant, string] => [a, t(a === "local" ? "welcome.local" : "welcome.channels")])} />
      <section className="border-b border-hairline py-5">
        <p className="text-sm text-stone">{t("cs.settings.note")}</p>
        <button type="button" onClick={openConnect} className="mt-2 min-h-10 rounded-lg border border-ink px-4 text-sm font-semibold transition-transform active:scale-[0.97]">{t("cs.settings.go")}</button>
      </section>
      <LocalModelCard t={t} />
      </>}
      {tab === "agents" && <>
      <ConnectClaude t={t} />
      <LeadCapSetting t={t} />
      <AgentsReposCard t={t} onPair={() => pick("notify")} />
      <AdapterLevels t={t} />
      </>}
      {tab === "policy" && <>
      <PolicyCard t={t} />
      <BudgetsCard t={t} />
      <TrustedCard t={t} />
      <PolicyLists t={t} />
      </>}
      {tab === "notify" && <>
      <PushSetting t={t} />
      <fieldset className="border-b border-hairline py-5">
        <legend className="float-start w-48 pe-4 font-semibold">{t("settings.notify")}</legend>
        {on !== "phone" && <><label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-ink" checked={prefs.notify} disabled={typeof Notification === "undefined"}
            onChange={(e) => {
              if (!e.target.checked) return set({ notify: false });
              void Notification.requestPermission().then((p) => set({ notify: p === "granted" }));
            }} />
          {t("settings.notifyOn")}
        </label>
        <p className="mt-2 text-xs text-stone">{t(typeof Notification !== "undefined" && Notification.permission === "denied" ? "settings.notifyDenied" : "settings.notifyHint")}</p></>}
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-ink" checked={prefs.sound}
            onChange={(e) => { set({ sound: e.target.checked }); if (e.target.checked) beep(); }} />
          {t("settings.sound")}
        </label>
        <p className="mt-2 text-xs text-stone">{t("settings.soundHint")}</p>
      </fieldset>
      {pc && <QuietSetting t={t} quiet={quiet} onSaved={onQuiet} />}
      {pc && <PhoneCard t={t} />}
      </>}
      {tab === "system" && <>
      {pc && <>
      <ClearUploads t={t} />
      <GuardianSetting t={t} />
      <p className="border-b border-hairline py-5 text-sm max-sm:hidden"><a href="#health" className="underline underline-offset-2 hover:text-torii">{t("health.settings")}</a></p>
      <ShareSetting health={health} onHealth={onHealth} t={t} lang={lang} />
      </>}
      {pc && <InstallWizard t={t} installed={(tool) => tool === "claude-code" && sensorsInstalled(health?.parts)} />}
      {on !== "phone" && <p className="pt-5"><button type="button" onClick={onKeys} className="text-sm underline underline-offset-2 hover:text-torii">{t("keys.link")}</button></p>}
      <div className="py-5">
        <ReportProblem t={t} className="font-semibold underline underline-offset-2 hover:text-torii" />
        <p className="mt-2 text-xs text-stone">{t("problem.hint")}</p>
      </div>
      {update !== undefined && (
        <div className="border-b border-hairline py-5">
          <Choice<UpdateMode> legend={t("settings.updates")} value={update.mode} onPick={pickUpdate} bare
            options={[["off", t("settings.updatesOff")], ["notify", t("settings.updatesNotify")], ["auto", t("settings.updatesAuto")]]} />
          <p className="mt-2 text-xs text-stone">{t("settings.updatesHint")}</p>
          <p className="mt-1 text-xs text-stone">{t("settings.updatesVersions", { current: update.current, latest: update.latest ?? t("settings.updatesUnknown") })}</p>
          {saveFailed && <p role="alert" className="mt-1 text-xs text-torii">{t("settings.updatesFailed")}</p>}
        </div>
      )}

      </>}
      </div>
      </div>
    </section>
  );
}
