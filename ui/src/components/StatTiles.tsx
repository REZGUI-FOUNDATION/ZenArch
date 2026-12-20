// The stat tiles row on top of the command screen (#88): needs you, working, stuck, idle and the
// Claude quota. Each number has its shape and word; torii is kept for the Needs you tile alone.
import { liveQuota, resetPast } from "../lib/quota-live.ts";
import { quotaWhy } from "../lib/server-text.ts";
import type { QuotaCell } from "../lib/api.ts";
import { clock, duration, percent } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import type { Kind } from "../lib/rows.ts";
import type { Tally } from "../lib/tiles.ts";
import { Shape } from "./Status.tsx";

const WORD: Record<Kind, Key> = { needs: "state.needs", working: "state.working", stuck: "state.stuck", idle: "state.idle" };

function Tile({ kind, n, help, t }: { kind: Kind; n: number; help?: string; t: T }) {
  const hot = kind === "needs" && n > 0;
  return (
    <div className={`flex flex-col gap-1 rounded-xl border p-4 ${hot ? "border-torii/50 bg-torii/8" : "border-hairline bg-raised"}`}>
      <h2 className="flex items-center gap-2 text-sm text-stone"><Shape kind={kind} />{t(WORD[kind])}</h2>
      <p className={`text-3xl font-semibold tracking-tight tabular-nums ${hot ? "text-torii" : ""}`}>{n}</p>
      {help !== undefined && <p className="text-xs text-stone">{help}</p>}
    </div>
  );
}

function Window({ label, pct, resets, t, lang }: { label: Key; pct: number | undefined; resets: string | undefined; t: T; lang: Lang }) {
  if (pct === undefined) return resetPast(resets, Date.now()) ? (
    <div className="min-w-0 grow basis-24">
      <p className="text-sm">{t(label)}</p>
      <p className="mt-1 text-xs text-stone">{t("top.resetPast", { time: clock(resets!, lang) })}</p>
    </div>
  ) : null;
  return (
    <div className="min-w-0 grow basis-24">
      <p className="flex flex-wrap justify-between gap-x-2 text-sm"><span>{t(label)}</span><span className="font-semibold tabular-nums">{percent(pct, lang)}</span></p>
      <progress className="meter mt-1.5" max={100} value={Math.min(100, Math.max(0, pct))} aria-label={t(label)} />
      {resets !== undefined && <p className="mt-1 text-xs text-stone">{t("top.resets", { time: clock(resets, lang) })}</p>}
    </div>
  );
}

interface Props { counts: Record<Kind, Tally>; /** Everything that waits, as in the header (waitingCount). */ needs: number; oldest?: number | undefined; quota: QuotaCell; t: T; lang: Lang }

export function StatTiles({ counts, needs, oldest, quota: sent, t, lang }: Props) {
  const quota = liveQuota(sent, Date.now());
  const split = (k: Kind) => t("top.counts", { s: counts[k].sessions, a: counts[k].agents });
  const total = (k: Kind) => counts[k].sessions + counts[k].agents;
  return (
    <section aria-label={t("tiles.label")} className="grid grid-cols-2 gap-3 pt-5 md:grid-cols-4 xl:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.6fr)]">
      <Tile kind="needs" n={needs} {...(oldest !== undefined ? { help: t("tiles.oldest", { d: duration(oldest, lang) }) } : {})} t={t} />
      <Tile kind="working" n={total("working")} help={split("working")} t={t} />
      <Tile kind="stuck" n={total("stuck")} help={split("stuck")} t={t} />
      <Tile kind="idle" n={total("idle")} help={split("idle")} t={t} />
      <div className="col-span-2 flex flex-col gap-2 rounded-xl border border-hairline bg-raised p-4 md:col-span-4 xl:col-span-1">
        <h2 className="text-sm text-stone">{t("tiles.quota")}</h2>
        {quota.recorded ? (
          <div className="flex flex-wrap gap-x-5 gap-y-3">
            <Window label="top.fiveHour" pct={quota.fiveHourPct} resets={quota.fiveHourResetsAt} t={t} lang={lang} />
            <Window label="top.sevenDay" pct={quota.sevenDayPct} resets={quota.sevenDayResetsAt} t={t} lang={lang} />
          </div>
        ) : (
          <p className="text-sm">{t("notRecorded")}{" "}<span className="text-stone">{quotaWhy(quota.why, t)}</span></p>
        )}
      </div>
    </section>
  );
}
