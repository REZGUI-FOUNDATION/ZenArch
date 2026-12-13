// The top line of layout A: quota, what waits for you, and whether the picture is ready and live.
import type { QuotaCell } from "../lib/api.ts";
import { clock, percent } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { Shape } from "./Status.tsx";

function Window({ label, pct, resets, t, lang }: { label: Key; pct?: number; resets?: string; t: T; lang: Lang }) {
  if (pct === undefined) return null;
  return (
    <div className="min-w-32 flex-1">
      <p className="flex justify-between gap-2 text-sm"><span>{t(label)}</span><span className="font-semibold tabular-nums">{percent(pct, lang)}</span></p>
      <progress className="meter mt-1" max={100} value={Math.min(100, Math.max(0, pct))} aria-label={t(label)} />
      {resets !== undefined && <p className="mt-0.5 text-xs text-stone">{t(Date.parse(resets) <= Date.now() ? "top.resetPast" : "top.resets", { time: clock(resets, lang) })}</p>}
    </div>
  );
}

function Cell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 py-3 md:px-5 md:first:ps-0">
      <h2 className="text-xs text-stone">{title}</h2>
      {children}
    </div>
  );
}

export function TopLine({ quota, waiting, sessions, agents, updated, t, lang }: { quota: QuotaCell; waiting: number; sessions: number; agents: number; updated?: string; t: T; lang: Lang }) {
  return (
    <div className="grid grid-cols-1 divide-hairline border-b border-hairline md:grid-cols-[2fr_1fr_1fr] md:divide-x rtl:md:divide-x-reverse">
      <Cell title={t("top.quota")}>
        {quota.recorded ? (
          <div className="flex gap-6">
            <Window label="top.fiveHour" t={t} lang={lang} {...(quota.fiveHourPct !== undefined ? { pct: quota.fiveHourPct } : {})} {...(quota.fiveHourResetsAt !== undefined ? { resets: quota.fiveHourResetsAt } : {})} />
            <Window label="top.sevenDay" t={t} lang={lang} {...(quota.sevenDayPct !== undefined ? { pct: quota.sevenDayPct } : {})} {...(quota.sevenDayResetsAt !== undefined ? { resets: quota.sevenDayResetsAt } : {})} />
          </div>
        ) : (
          <p className="text-sm">{t("notRecorded")}<span className="ms-2 text-stone">{quota.why}</span></p>
        )}
      </Cell>
      <Cell title={t("top.waiting")}>
        <p className="flex items-center gap-2 text-2xl font-semibold tabular-nums">{waiting > 0 && <Shape kind="needs" className="size-4" />}{waiting}</p>
      </Cell>
      <Cell title={t("top.ready")}>
        <p className="text-sm">{t("top.counts", { s: sessions, a: agents })}</p>
        {updated !== undefined && <p className="text-xs text-stone">{t("top.updated", { time: clock(updated, lang) })}</p>}
      </Cell>
    </div>
  );
}
