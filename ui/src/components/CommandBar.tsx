// The command bar (#88, mockup v3): where you will tell your assistant what to do. Shown now, disabled,
// so the road is visible (ROADMAP rule 12: nothing hidden); it arrives in phase 2.
import { ArrowRight, ChevronRight } from "lucide-react";
import type { T } from "../lib/i18n.ts";

export function CommandBar({ t }: { t: T }) {
  return (
    <div className="sticky bottom-0 z-30 bg-gradient-to-t from-paper from-60% to-transparent pt-4 pb-3">
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-strong bg-raised px-4 py-2.5 opacity-80">
        <ChevronRight size={16} className="shrink-0 text-stone" aria-hidden />
        <input type="text" disabled aria-describedby="cmdbar-soon" placeholder={t("cmdbar.placeholder")} aria-label={t("cmdbar.placeholder")}
          className="min-w-0 flex-1 cursor-not-allowed bg-transparent text-sm placeholder:text-stone" />
        <span id="cmdbar-soon" className="shrink-0 whitespace-nowrap rounded-full border border-hairline px-2.5 py-0.5 text-xs text-stone">{t("cmdbar.soon")}</span>
        <button type="button" disabled aria-label={t("cmdbar.send")} className="grid size-8 shrink-0 cursor-not-allowed place-items-center rounded-md border border-hairline text-stone">
          <ArrowRight size={14} aria-hidden className="rtl:-scale-x-100" />
        </button>
      </div>
    </div>
  );
}
