// The Needs-you tab (P2-041, board decision 1 of 15/12/2026): one list of permission requests and waiting
// sessions, oldest first, and a pane with the selected one. Requests are answered in the pane; other asks are
// answered in their session. The pane shows the card with the risk, the effect, the source, Allow and Deny. Right to left mirrors the two panes (the grid follows the page direction).
// The risk mark shows the level the policy engine gives each request (P2-023).
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNow } from "../hooks/useNow.ts";
import type { Sitrep } from "../lib/api.ts";
import { project } from "../lib/decisions.ts";
import { duration } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { follow, inbox, inboxKey, stepFrom } from "../lib/inbox.ts";
import type { Entry } from "../lib/inbox.ts";
import { boardWait, toAsks, withoutCarded } from "../lib/needs.ts";
import { splitMuted } from "../lib/pins.ts";
import type { Pins } from "../lib/pins.ts";
import { waited } from "../lib/stream.ts";
import { whyNow } from "../lib/why-now.ts";
import { isTypingTarget } from "../lib/welcome.ts";
import type { LiveState } from "../lib/stream.ts";
import { DecisionCard } from "./Decisions.tsx";
import { AskCard, reasonText, RepairsWaiting } from "./NeedsYou.tsx";
import { RiskMark } from "./RiskMark.tsx";
import { Shape } from "./Status.tsx";
import { useAgentsRepo } from "../hooks/useAgentsRepo.ts";

const titleOf = (e: Entry, t: T) => (e.type === "decision" ? t("decision.title", { tool: e.d.tool }) : reasonText(e.ask, t));
const whoOf = (e: Entry, t: T) => (e.type === "decision" ? (project(e.d.cwd) ?? t("decision.fromSession")) : e.ask.who);

export function NeedsTab({ s, live, t, lang, pins }: { s: Sitrep; live: LiveState; t: T; lang: Lang; pins: Pins }) {
  const now = useNow(1000);
  const decisions = live.decisions ?? [];
  const { repos } = useAgentsRepo();
  const asks = splitMuted(withoutCarded(toAsks(s, repos), decisions), pins.muted).shown;
  const list = inbox(decisions, asks, now, (a) => (a.item ? waited(a.item, live, now).ms : a.step?.waitingMs ?? boardWait(a, now)));
  const [sel, setSel] = useState<string>();
  const before = useRef<Entry[]>([]);
  const cur = sel === undefined ? list[0]?.key : follow(before.current, list, sel); // until the human picks, the oldest
  useEffect(() => {
    before.current = list;
    if (sel !== undefined && cur !== sel) setSel(cur);
  });
  const picked = list.find((e) => e.key === cur);
  const repairs = live.health?.waiting.length ?? 0;
  // A key press is tied to the item it was pressed on, so it never acts on the next one after an answer.
  const [order, setOrder] = useState<{ what: "allow" | "deny"; n: number; key: string }>();
  const keyed = useRef({ list, cur });
  keyed.current = { list, cur };
  useEffect(() => { // P2-043: J/K or arrows move, A allows, D opens the deny note
    const onKey = (e: KeyboardEvent) => {
      const k = inboxKey(e, isTypingTarget(e.target as HTMLElement | null), document.querySelector("[aria-modal=true]") !== null);
      if (k === undefined) return;
      e.preventDefault();
      const { list: l, cur: c } = keyed.current;
      if (k === "next" || k === "prev") setSel(stepFrom(l, c, k === "next" ? 1 : -1));
      else if (c !== undefined) setOrder((o) => ({ what: k, n: (o?.n ?? 0) + 1, key: c }));
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  if (list.length === 0) {
    return (
      <section aria-labelledby="inbox-title" className="py-6">
        <h2 id="inbox-title" className="sr-only">{t("needs.title")}</h2>
        {repairs > 0 ? <div className="rounded-xl bg-raised"><RepairsWaiting n={repairs} t={t} /></div>
          : <div className="rounded-xl border border-dashed border-hairline bg-raised p-6 text-sm"><p>{t("needs.empty")}</p><p className="mt-1 text-stone">{t("needs.emptyHint")}</p></div>}
      </section>
    );
  }
  return (
    <section aria-labelledby="inbox-title" className="grid items-start gap-4 py-4 max-sm:flex max-sm:min-h-[calc(100dvh-var(--head)-var(--bar))] max-sm:flex-col max-sm:items-stretch max-sm:pt-3 max-sm:pb-0 lg:grid-cols-[minmax(16rem,24rem)_minmax(0,1fr)]">
      {repairs > 0 && <div className="rounded-xl bg-raised lg:col-span-2"><RepairsWaiting n={repairs} t={t} /></div>}
      <div className="hidden rounded-xl border border-hairline bg-raised lg:block">
        <h2 id="inbox-title" className="flex items-center gap-2 border-b border-hairline px-4 py-3 font-semibold">
          <Shape kind="needs" />{t("needs.title")}<span aria-live="polite" className="ms-auto text-xs font-normal text-stone">{t("needs.waitingN", { n: list.length })}</span>
        </h2>
        <ul aria-label={t("inbox.list")} className="flex flex-col divide-y divide-hairline">
          {list.map((e) => {
            const on = e.key === cur;
            return (
              <li key={e.key}>
                <button type="button" aria-current={on ? "true" : undefined} onClick={() => setSel(e.key)}
                  className={`flex w-full flex-col gap-1 px-4 py-2.5 text-start text-sm transition-colors ${on ? "bg-sunken shadow-[inset_2px_0_0_var(--torii)] rtl:shadow-[inset_-2px_0_0_var(--torii)]" : "hover:bg-sunken"}`}>
                  <span className="flex w-full items-center gap-2 font-medium"><Shape kind="needs" /><span className="truncate">{titleOf(e, t)}</span>{e.type === "decision" && <span className="ms-auto"><RiskMark level={e.d.risk} t={t} /></span>}</span>
                  <span className="flex w-full items-baseline gap-2 text-xs text-stone">
                    <bdi className="truncate">{whoOf(e, t)}</bdi>
                    <span className="ms-auto shrink-0 tabular-nums">{e.waitMs === undefined ? t("inbox.waitUnknown") : t("needs.waiting", { d: duration(e.waitMs, lang) })}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {picked && (
        <div aria-label={t("inbox.pane")} role="region" className="flex flex-col gap-3 rounded-xl border border-hairline bg-raised p-4 max-sm:flex-1 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
          {/* Phone (P2-044): one card at a time, its place in the list, previous and next. The arrows follow the reading direction. */}
          <nav aria-label={t("inbox.list")} className="flex items-center gap-2 lg:hidden">
            <span aria-live="polite" className="text-sm font-semibold tabular-nums">{t("inbox.position", { i: list.findIndex((e) => e.key === cur) + 1, n: list.length })}</span>
            <button type="button" onClick={() => setSel(stepFrom(list, cur, -1))} disabled={list[0]?.key === cur} aria-label={t("inbox.prev")}
              className="ms-auto grid size-11 place-items-center rounded-md border border-hairline text-stone active:scale-[0.97] disabled:opacity-40"><ChevronLeft size={18} className="rtl:rotate-180" aria-hidden /></button>
            <button type="button" onClick={() => setSel(stepFrom(list, cur, 1))} disabled={list[list.length - 1]?.key === cur}
              className="flex min-h-11 items-center gap-1 rounded-md border border-strong px-3 text-sm font-medium active:scale-[0.97] disabled:opacity-40">{t("inbox.next")}<ChevronRight size={18} className="rtl:rotate-180" aria-hidden /></button>
          </nav>
          <p className="text-sm"><span className="font-semibold">{t("why.label")}</span> {whyNow(picked, t, lang)}</p>
          {picked.type === "decision" ? (
            <>
              <ul className="max-sm:flex max-sm:flex-1 max-sm:flex-col"><DecisionCard key={picked.key} page d={picked.d} t={t} now={now} order={order?.key === picked.key ? order : undefined} /></ul>
            </>
          ) : (
            <>
              <ul><AskCard ask={picked.ask} t={t} lang={lang} live={live} now={now} pins={pins} /></ul>
              {picked.ask.step === undefined && <p className="text-xs text-stone">{t(picked.ask.board === undefined ? "inbox.answerThere" : "needs.board.where")}</p>}
            </>
          )}
        </div>
      )}
    </section>
  );
}
