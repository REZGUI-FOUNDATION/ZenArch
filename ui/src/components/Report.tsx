// The situation report, centre of layout A. Phase 1 shows the basic report; the chat with the lead comes later.
import { blockerText } from "../lib/server-text.ts";
import { clock, count } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import type { Sitrep } from "../lib/api.ts";
import { summarize } from "../lib/report.ts";
import { CopyReport } from "./CopyReport.tsx";
import { ConnState } from "./LinkState.tsx";
import { Shape, Status } from "./Status.tsx";

export function Report({ s, t, lang }: { s: Sitrep; t: T; lang: Lang }) {
  const r = summarize(s);
  const n = (x: number) => count(x, lang);
  return (
    <section aria-labelledby="report-title" className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="report-title" className="text-xl font-semibold">{t("report.title")}</h2>
        <CopyReport t={t} />
      </div>
      <p className="text-xs text-stone">{t("report.window", { time: clock(s.to, lang) })}</p>
      <p className="mt-3 text-base">{t("report.summary", { p: n(r.prompts), c: n(r.toolCalls), f: n(r.toolFailures), files: n(r.files) })}</p>
      {r.active.length === 0 && <p className="mt-3 text-stone">{t("report.none")}</p>}
      <ul className="mt-4 divide-y divide-hairline border-y border-hairline">
        {r.active.map((x) => (
          <li key={x.session} className="py-3">
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <bdi className="font-semibold">{x.project ?? x.session.slice(0, 8)}</bdi>
              <bdi className="font-mono text-xs text-stone">{x.session.slice(0, 8)}</bdi>
              {x.model !== undefined && <bdi className="text-sm text-stone">{x.model}</bdi>}
              <span className="ms-auto text-sm text-stone"><Status kind={x.ask ? "needs" : x.state} word={t(x.ask ? "state.needs" : `state.${x.state}`)} /></span>
            </p>
            <p className="mt-1 text-sm">
              {t("report.session", { p: n(x.prompts), c: n(x.toolCalls) })}
              {x.toolFailures > 0 && <span className="text-stone">, {t("report.failed", { n: n(x.toolFailures) })}</span>}
            </p>
            {x.filesChanged.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {x.filesChanged.map((f) => <li key={f}><bdi className="rounded-sm border border-hairline px-1.5 py-0.5 font-mono text-xs">{f}</bdi></li>)}
              </ul>
            )}
            {x.blocker !== undefined && <p className="mt-2 text-sm">{t("report.blocker")} <bdi>{blockerText(x.blocker, t)}</bdi></p>}
          </li>
        ))}
      </ul>
      {r.quiet > 0 && <p className="mt-3 text-sm text-stone">{t("report.quiet", { n: n(r.quiet) })}</p>}
      {r.companies.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold">{t("report.companies")}</h3>
          <ul className="mt-2 divide-y divide-hairline border-y border-hairline">
            {r.companies.map((c) => (
              <li key={c.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                <bdi className="font-semibold">{c.name}</bdi>
                <span className="text-stone">{t("report.company", { n: n(c.total) })}</span>
                {c.lostSince === undefined ? (
                  <>
                    <Status kind="working" word={`${n(c.working)} ${t("state.working")}`} />
                    <Status kind="stuck" word={`${n(c.stuck)} ${t("state.stuck")}`} />
                    <Status kind="idle" word={`${n(c.idle)} ${t("state.idle")}`} />
                  </>
                ) : (
                  // A company that does not answer (audit item 2.9): its agents' old states would be a guess.
                  <>
                    <ConnState phase="lost" more={t("report.unreachable", { time: clock(c.lostSince, lang) })} t={t} />
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-stone"><Shape kind="unknown" /><span>{t("link.agentsUnknown", { n: n(c.total) })}</span></span>
                  </>
                )}
                <span className="ms-auto text-xs text-stone">{t("report.seen", { time: clock(c.seenAt, lang) })}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
