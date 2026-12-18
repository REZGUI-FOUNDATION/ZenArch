// The usage line in the middle of the footer (P1-045), like a terminal status line: the 5 h and 7 d windows,
// then the selected session's model, effort, context used and cache state. Parts with no data are left out.
import { Flame, Snowflake } from "lucide-react";
import type { ReactNode } from "react";
import type { QuotaCell } from "../lib/api.ts";
import { percent } from "../lib/format.ts";
import { liveQuota } from "../lib/quota-live.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { cacheState, tokens } from "../lib/usage-line.ts";
import type { SessionLine } from "../lib/usage-line.ts";

const EFFORT_KEYS = ["low", "medium", "high", "xhigh", "max"];

function Meter({ label, pct, lang }: { label: string; pct: number; lang: Lang }) {
  const v = Math.min(100, Math.max(0, pct));
  return (
    <span className="inline-flex items-center gap-1" title={`${label} ${percent(v, lang)}`}>
      <span>{label}</span>
      <span aria-hidden className="relative h-1.5 w-10 overflow-hidden rounded-full bg-ink/10">
        <span className={`absolute inset-y-0 start-0 rounded-full ${v >= 90 ? "bg-torii" : v >= 70 ? "bg-ochre" : "bg-moss"}`} style={{ width: `${v}%` }} />
      </span>
      <span className="tabular-nums">{percent(v, lang)}</span>
    </span>
  );
}

export function UsageLine({ t, lang, quota: sent, line, now }: { t: T; lang: Lang; quota: QuotaCell; line: SessionLine | undefined; now: number }) {
  const quota = liveQuota(sent, now); // an expired window shows no percent
  const parts: ReactNode[] = [];
  if (quota.recorded && quota.fiveHourPct !== undefined) parts.push(<Meter key="5h" label="5h" pct={quota.fiveHourPct} lang={lang} />);
  if (quota.recorded && quota.sevenDayPct !== undefined) parts.push(<Meter key="7d" label="7d" pct={quota.sevenDayPct} lang={lang} />);
  if (line?.model !== undefined) {
    const effort = line.effort !== undefined && EFFORT_KEYS.includes(line.effort) ? ` · ${t(`effort.${line.effort}` as Key)}` : "";
    parts.push(<bdi key="m" className="truncate">{line.model}{effort}</bdi>);
  }
  if (line?.contextPct !== undefined) {
    const size = line.contextSize !== undefined ? ` / ${tokens(line.contextSize)}` : "";
    parts.push(<span key="c" title={t("usage.context")}>{t("usage.ctx")} <span className="tabular-nums">{percent(line.contextPct, lang)}</span>{size}</span>);
  }
  const cache = line === undefined ? undefined : cacheState(line, now);
  if (cache !== undefined) {
    parts.push(<span key="k" className="inline-flex items-center gap-1" title={t("usage.cacheHint")}>
      {cache === "warm" ? <Flame size={12} aria-hidden /> : <Snowflake size={12} aria-hidden />}{t(cache === "warm" ? "usage.warm" : "usage.cold")}
    </span>);
  }
  if (parts.length === 0) return null;
  return (
    <p aria-label={t("usage.label")} className="flex min-w-0 flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 whitespace-nowrap px-1.5 text-[11px] text-stone">
      {parts.flatMap((p, i) => (i === 0 ? [p] : [<span key={`s${i}`} aria-hidden className="text-stone/50">│</span>, p]))}
    </p>
  );
}
