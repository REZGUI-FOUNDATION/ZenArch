// The human's single inbox (layout A, side column). Permission requests from the decision hook come first
// and can be answered here (P2-007); other asks are answered in the session itself.
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { duration } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { askCount, boardWait, withoutCarded, type Ask } from "../lib/needs.ts";
import { BoardAct } from "./RepoAct.tsx";
import { Decisions } from "./Decisions.tsx";
import { splitMuted } from "../lib/pins.ts";
import type { Pins } from "../lib/pins.ts";
import { waited } from "../lib/stream.ts";
import type { LiveState } from "../lib/stream.ts";
import { SessionTools } from "./SessionTools.tsx";
import { StepAnswer } from "./StepAnswer.tsx";
import { Shape } from "./Status.tsx";

const REASON: Record<Exclude<Ask["reason"], "approvals">, Key> = {
  permission: "reason.permission", elicitation: "reason.elicitation", input: "reason.input", "idle-prompt": "reason.idle-prompt", approval: "reason.approval", step: "reason.step", "board-issue": "reason.board-issue",
};

/** The words for why an ask waits. */
export const reasonText = (ask: Ask, t: T) => (ask.reason === "approvals" ? (ask.n === 1 ? t("reason.approvalsOne") : t("reason.approvals", { n: ask.n ?? 0 })) : t(REASON[ask.reason]));

export function AskCard({ ask, t, lang, live, now, pins }: { ask: Ask; t: T; lang: Lang; live: LiveState; now: number; pins: Pins }) {
  const bw = boardWait(ask, now);
  const w = ask.item ? waited(ask.item, live, now) : ask.step ? { ms: ask.step.waitingMs, atLeast: false } : bw === undefined ? undefined : { ms: bw, atLeast: false };
  const d = w ? duration(w.ms, lang) : undefined;
  return (
    <li className="rounded-lg border border-hairline border-s-2 border-s-torii bg-paper p-4">
      <p className="flex items-center gap-2 font-semibold">
        <Shape kind="needs" />
        {reasonText(ask, t)}
        {ask.tool !== undefined && <span className="font-normal text-stone">{t("needs.tool", { tool: ask.tool })}</span>}
        {ask.item && <span className="ms-auto"><SessionTools session={ask.item.session} pins={pins} t={t} /></span>}
      </p>
      <p className="mt-1 text-sm">
        <bdi>{ask.who}</bdi>
        {ask.where !== undefined && <span className="ms-2 font-mono text-xs text-stone"><bdi>{ask.where}</bdi></span>}
      </p>
      {ask.message !== undefined && <p className={`mt-2 text-sm ${ask.step ? "whitespace-pre-wrap break-words" : "line-clamp-3 text-stone"}`}><bdi>{ask.message}</bdi></p>}
      {w && d && <p className="mt-2 text-xs text-stone">{t("needs.waiting", { d: w.atLeast ? t("time.atLeast", { d }) : d })}</p>}
      {ask.board !== undefined && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm">
          <span className="text-stone">{t("needs.board.by", { author: ask.board.author })}</span>
          <a href={ask.board.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 underline underline-offset-2 hover:text-torii max-sm:min-h-11">{t("needs.board.open")}<ExternalLink size={13} aria-hidden className="rtl:-scale-x-100" /></a>
        </p>
      )}
      {ask.board !== undefined && <BoardAct repo={ask.board.repo} number={ask.board.number} t={t} />}
      {ask.step && <StepAnswer key={ask.key} step={ask.step} t={t} />}
    </li>
  );
}

/** Repairs that wait for the human's yes (Health, "Waits for you") are asks too: Needs you names them and links there
 *  (audit 18/12/2026, section 3), so it never says "Nothing needs you" while one waits. */
export function RepairsWaiting({ n, t }: { n: number; t: T }) {
  if (n === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-hairline p-3 text-sm">
      <Shape kind="needs" /><span>{t("needs.repairs", { n })}</span>
      <a href="#health" className="inline-flex min-h-9 items-center underline underline-offset-2 hover:text-torii max-sm:min-h-11">{t("needs.repairs.go")}</a>
    </p>
  );
}

export function NeedsYou({ asks, t, lang, live, now, pins }: { asks: Ask[]; t: T; lang: Lang; live: LiveState; now: number; pins: Pins }) {
  const [showMuted, setShowMuted] = useState(false);
  const decisions = live.decisions ?? [];
  // A session whose request has a card here does not show its plain "asks permission" line twice.
  const open = withoutCarded(asks, decisions);
  const { shown, muted } = splitMuted(open, pins.muted);
  const list = showMuted ? open : shown;
  const repairs = live.health?.waiting.length ?? 0;
  return (
    <section aria-labelledby="needs-title" className="flex flex-col gap-3 rounded-xl border border-hairline bg-raised p-4">
      <h2 id="needs-title" className="flex items-center gap-2 text-lg font-semibold">
        <Shape kind="needs" />{t("needs.title")}
        <span aria-live="polite" className="ms-auto text-xs font-normal text-stone">{t("needs.waitingN", { n: askCount(shown) + decisions.length })}</span>
      </h2>
      <RepairsWaiting n={repairs} t={t} />
      {list.length + decisions.length === 0 ? repairs > 0 ? null : (
        <div className="rounded-lg border border-dashed border-hairline p-4 text-sm">
          <p>{t("needs.empty")}</p>
          <p className="mt-1 text-stone">{t("needs.emptyHint")}</p>
        </div>
      ) : (
        <ol className="flex flex-col gap-3">
          <Decisions list={decisions} t={t} />
          {list.map((ask) => <AskCard key={ask.key} ask={ask} t={t} lang={lang} live={live} now={now} pins={pins} />)}
        </ol>
      )}
      {muted.length > 0 && (
        <button type="button" aria-expanded={showMuted} onClick={() => setShowMuted(!showMuted)} className="self-start rounded-md text-xs text-stone underline underline-offset-2 hover:text-ink">
          {t(showMuted ? "pins.hideMuted" : "pins.mutedN", { n: muted.length })}
        </button>
      )}
      <p className="text-xs text-stone">{t("needs.readOnly")}</p>
    </section>
  );
}
