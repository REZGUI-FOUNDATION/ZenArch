// Cost & quota: the subscription windows as Claude Code's status line last recorded them.
// Cost stays "not recorded": the plan has no per-token bill and ZenArch never estimates one.
import { NO_COST } from "../lib/cost-words.ts";
import { liveQuota } from "../lib/quota-live.ts";
import { quotaWhy } from "../lib/server-text.ts";
import type { QuotaCell } from "../lib/api.ts";
import { clock, duration, percent } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";

function Big({ label, pct, resets, t, lang, now }: { label: Key; pct: number | undefined; resets: string | undefined; t: T; lang: Lang; now: number }) {
  return (
    <div className="rounded-lg border border-hairline bg-raised p-6">
      <h2 className="text-sm text-stone">{t(label)}</h2>
      {pct === undefined ? (resets !== undefined && Date.parse(resets) <= now ? null : <p className="mt-2">{t("notRecorded")}</p>) : (
        <>
          <p className="mt-1 text-5xl font-semibold tabular-nums">{percent(pct, lang)}</p>
          <progress className="meter mt-4" max={100} value={Math.min(100, Math.max(0, pct))} aria-label={t(label)} />
        </>
      )}
      {resets !== undefined && Date.parse(resets) <= now && <p className="mt-3 text-sm">{t("quota.resetPast", { time: clock(resets, lang, now) })}</p>}
      {resets !== undefined && Date.parse(resets) > now && (
        <p className="mt-3 text-sm">{t("quota.resetsIn", { d: duration(Date.parse(resets) - now, lang), time: clock(resets, lang, now) })}</p>
      )}
    </div>
  );
}

export function Quota({ quota: sent, t, lang, now }: { quota: QuotaCell; t: T; lang: Lang; now: number }) {
  const quota = liveQuota(sent, now);
  return (
    <section aria-labelledby="quota-title" className="max-w-4xl py-6">
      <h1 id="quota-title" className="text-2xl font-semibold">{t("tab.quota")}</h1>
      <p className="mt-1 text-sm text-stone">{t("quota.source")}</p>
      {quota.recorded ? (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <Big label="top.fiveHour" pct={quota.fiveHourPct} resets={quota.fiveHourResetsAt} t={t} lang={lang} now={now} />
            <Big label="top.sevenDay" pct={quota.sevenDayPct} resets={quota.sevenDayResetsAt} t={t} lang={lang} now={now} />
          </div>
          <p className="mt-3 text-xs text-stone">{t("quota.recorded", { time: clock(quota.ts, lang, now), d: duration(now - Date.parse(quota.ts), lang) })}</p>
        </>
      ) : (
        <p className="mt-6">{t("notRecorded")}{" "}<bdi className="text-stone">{quotaWhy(quota.why, t)}</bdi></p>
      )}
      <h2 className="mt-8 font-semibold">{t("quota.cost")}</h2>
      <p className="mt-1 text-sm">{quota.recorded ? NO_COST : t("notRecorded")}{" "}<span className="text-stone">{t("quota.costWhy")}</span></p>
    </section>
  );
}
