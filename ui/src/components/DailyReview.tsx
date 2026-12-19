// The Daily Review (P2-082): five short sections at the first opening of the day, built by the server from the
// journal and the audit log (GET /api/review, which also saves reviews/<day>.md). Closing it hides it until tomorrow.
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { clock, count, duration, percent } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { localDay, parseReview, REVIEW_KEY, reviewDue, sameNameMarks } from "../lib/review.ts";
import type { DailyReview as Review } from "../lib/review.ts";
import { blockerText, quotaWhy } from "../lib/server-text.ts";

function read(): string | null {
  try { return localStorage.getItem(REVIEW_KEY); } catch { return null; }
}

/** At most this many lines per section; the rest is counted (the saved file has them all). */
const MAX_LINES = 6;

function Part({ title, empty, items, more }: { title: string; empty: string; items: ReactNode[]; more: (n: number) => string }) {
  return (
    <>
      <h3 className="mt-4 text-sm font-semibold">{title}</h3>
      {items.length === 0 ? <p className="mt-1 text-sm text-stone">{empty}</p> : (
        <ul className="mt-1 list-disc space-y-0.5 ps-5 text-sm">
          {items.slice(0, MAX_LINES).map((x, i) => <li key={i}>{x}</li>)}
          {items.length > MAX_LINES && <li className="text-stone">{more(items.length - MAX_LINES)}</li>}
        </ul>
      )}
    </>
  );
}

export function DailyReview({ t, lang }: { t: T; lang: Lang }) {
  const [open, setOpen] = useState(() => reviewDue(read(), new Date()));
  const [review, setReview] = useState<Review | "error">();
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/review", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((v) => alive && setReview(parseReview(v) ?? "error"), () => alive && setReview("error"));
    return () => { alive = false; };
  }, [open]);
  if (!open || review === undefined) return null;
  const close = () => {
    try { localStorage.setItem(REVIEW_KEY, localDay(new Date())); } catch {
      // silent: blocked storage: the review shows again next time
    }
    setOpen(false);
  };
  const more = (n: number) => t("review.more", { n: count(n, lang) });
  const marks = review === "error" ? new Map<string, number>() : sameNameMarks([...review.needsYou, ...review.done, ...review.broken]);
  const name = (x: { session: string; project?: string }) => {
    const mark = marks.get(x.session);
    return <bdi title={mark === undefined ? undefined : x.session}>{x.project ?? x.session.slice(0, 8)}{mark !== undefined && <span className="text-stone"> ({t("review.sameName", { n: mark })})</span>}</bdi>;
  };
  return (
    <section aria-labelledby="review-title" className="mt-4 max-w-3xl rounded-lg border border-hairline bg-raised p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 id="review-title" className="text-xl font-semibold">{t("review.title")}</h2>
        <button type="button" onClick={close} aria-label={t("review.close")} className="rounded-md border border-hairline px-2 py-1 text-sm focus-visible:outline-2">✕</button>
      </div>
      {review === "error" ? <p className="mt-2 text-sm">{t("review.unreadable")}</p> : (
        <>
          <p className="text-xs text-stone">{t("review.window")} {t("review.saved")} <bdi dir="ltr" className="whitespace-nowrap font-mono">reviews/{review.day}.md</bdi></p>
          <Part more={more} title={t("review.waiting")} empty={t("review.noneWaiting")} items={[
            ...review.needsYou.map((x) => <>{name(x)}: {t(`reason.${x.reason}` as Key)}{x.tool !== undefined && <> (<bdi>{x.tool}</bdi>)</>}, {duration(x.waitingMs, lang)}</>),
            ...review.requests.map((d) => <>{t("review.request", { tool: d.tool })}{d.project !== undefined && <> · <bdi>{d.project}</bdi></>}, {duration(d.waitingMs, lang)}</>),
            ...review.agents.filter((c) => c.pendingApprovals > 0).map((c) => <><bdi>{c.companyName ?? c.company}</bdi>: {c.pendingApprovals === 1 ? t("reason.approvalsOne") : t("reason.approvals", { n: count(c.pendingApprovals, lang) })}</>),
          ]} />
          <Part more={more} title={t("review.done")} empty={t("review.noneDone")} items={review.done.map((x) => <>{name(x)}: {t("report.session", { p: count(x.prompts, lang), c: count(x.toolCalls, lang) })}</>)} />
          <Part more={more} title={t("review.wrong")} empty={t("review.noneWrong")} items={[
            ...review.broken.map((x) => <>{name(x)}: {x.blocker !== undefined ? <bdi>{blockerText(x.blocker, t)}</bdi> : t("report.failed", { n: count(x.toolFailures, lang) })}</>),
            ...review.secrets.map((x) => <>{t("review.secret", { file: x.file })}</>),
            ...review.agents.filter((c) => c.unreachableSince !== undefined).map((c) => <><bdi>{c.companyName ?? c.company}</bdi>: {t("review.unreachable")}</>),
            ...review.agents.flatMap((c) => c.agents.filter((a) => !a.ended && a.state === "stuck").map((a) => <><bdi>{c.companyName ?? c.company} / {a.name}</bdi>: {t("state.stuck")}</>)),
          ]} />
          <Part more={more} title={t("review.decisions")} empty={t("review.noneDecisions")} items={review.decisions.map((d) => <>{t(d.behavior === "allow" ? "review.allowed" : "review.denied", { tool: d.tool })}, {clock(d.at, lang)}</>)} />
          <h3 className="mt-4 text-sm font-semibold">{t("review.quota")}</h3>
          <p className="mt-1 text-sm">
            {!review.quota.recorded ? quotaWhy(review.quota.why, t) : [
              review.quota.fiveHourPct !== undefined ? t("review.fiveHour", { p: percent(review.quota.fiveHourPct, lang) }) : undefined,
              review.quota.sevenDayPct !== undefined ? t("review.sevenDay", { p: percent(review.quota.sevenDayPct, lang) }) : undefined,
            ].filter((x) => x !== undefined).join(" · ")}
          </p>
        </>
      )}
    </section>
  );
}
