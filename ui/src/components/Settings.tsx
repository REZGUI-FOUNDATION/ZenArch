// Settings (phase 1): language with full right-to-left Arabic, and the theme. Stored in this browser only.
import type { Lang, T } from "../lib/i18n.ts";
import type { SetPrefs } from "../hooks/usePrefs.ts";
import type { Prefs, Theme } from "../lib/prefs.ts";

function Choice<V extends string>({ legend, value, options, onPick }: { legend: string; value: V; options: [V, string][]; onPick: (v: V) => void }) {
  return (
    <fieldset className="border-b border-hairline py-5">
      <legend className="float-start w-48 pe-4 font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, label]) => (
          <label key={v} className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-torii ${v === value ? "border-ink bg-ink text-paper" : "border-strong hover:border-ink"}`}>
            <input type="radio" className="sr-only" checked={v === value} onChange={() => onPick(v)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Settings({ prefs, set, t }: { prefs: Prefs; set: SetPrefs; t: T }) {
  const pickLang = (v: Lang | "auto") => set(v === "auto" ? { lang: undefined } : { lang: v });
  return (
    <section aria-labelledby="settings-title" className="max-w-3xl py-6">
      <h1 id="settings-title" className="text-2xl font-semibold">{t("tab.settings")}</h1>
      <p className="mt-1 text-sm text-stone">{t("settings.local")}</p>
      <Choice legend={t("settings.language")} value={prefs.lang ?? "auto"} onPick={pickLang}
        options={[["auto", t("settings.browser")], ["en", "English"], ["ar", "العربية"]]} />
      <Choice<Theme> legend={t("settings.theme")} value={prefs.theme} onPick={(theme) => set({ theme })}
        options={[["system", t("settings.system")], ["light", t("settings.light")], ["dark", t("settings.dark")]]} />
    </section>
  );
}
