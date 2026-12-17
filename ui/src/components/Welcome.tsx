// First-run card: shown on the Command page while no session and no agent company exists. Since P6-134 it no longer asks
// for the assistant: the connect screen does that, so this card only opens it and shows the demo command.
import { CopyLine } from "./CopyLine.tsx";
import { openConnect } from "../lib/connect-call.ts";
import type { T } from "../lib/i18n.ts";

export function Welcome({ t }: { t: T }) {
  return (
    <section aria-labelledby="welcome-title" className="mt-4 rounded-xl border border-hairline bg-raised">
      <header className="border-b border-hairline px-4 py-3">
        <h2 id="welcome-title" className="font-semibold">{t("welcome.title")}</h2>
        <p className="text-xs text-stone">{t("cs.welcome.lead")}</p>
      </header>
      <div className="p-4">
        <button type="button" onClick={openConnect} className="min-h-11 rounded-xl bg-ink px-4 font-semibold text-paper transition-transform active:scale-[0.97]">{t("cs.settings.go")}</button>
        <div className="mt-4 border-t border-hairline pt-3">
          <p className="text-xs text-stone">{t("welcome.demoNote")}</p>
          <CopyLine cmd="zenarch demo" t={t} />
        </div>
      </div>
    </section>
  );
}
