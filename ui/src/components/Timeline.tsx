// The replay timeline (P6-156): a drawer from a session row or a task card with what happened, in time order, as a calm
// list. View only: nothing here runs anything again. The text comes redacted from the server and is shown escaped.
import { ArrowDownToLine, FilePenLine, History, MessageSquareText, ReceiptText, Scale, ShieldCheck, TriangleAlert, Wrench, X, Dot } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { auditWhat } from "../lib/audit-words.ts";
import { localeOf } from "../lib/i18n.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { counts, dayMarks, FILTERS, fetchTimeline, keeps, whatOf } from "../lib/timeline.ts";
import type { Entry, Fetched, Filter, Kind, Subject } from "../lib/timeline.ts";
import { Reading } from "./WaitingMark.tsx";

const ICON: Record<Kind, LucideIcon> = { request: MessageSquareText, tool: Wrench, decision: ShieldCheck, policy: Scale, file: FilePenLine, problem: TriangleAlert, receipt: ReceiptText, note: Dot };
const FOCUSABLE = "button:not(:disabled), [tabindex]:not([tabindex='-1'])";
const press = "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]";

function Row({ e, t, lang, day }: { e: Entry; t: T; lang: Lang; day: boolean }) {
  const Icon = ICON[e.kind];
  const when = new Date(e.at);
  const who = e.who === "you" || e.who === "agent" || e.who === "zenarch" ? t(`tl.who.${e.who}`) : undefined;
  const what = whatOf(e);
  const text = lang === "ar" && e.textAr !== undefined ? e.textAr : e.text;
  const mono = e.kind === "tool" || e.kind === "file";
  return (
    <>
      {day && <li role="presentation" className="pt-4 pb-1 text-xs font-semibold text-stone">{new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "medium" }).format(when)}</li>}
      <li className="grid grid-cols-[3.75rem_1.25rem_minmax(0,1fr)] items-start gap-x-3 py-2">
        <time dateTime={e.at} dir="ltr" className="pt-0.5 text-end text-xs tabular-nums text-stone">{new Intl.DateTimeFormat(localeOf(lang), { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(when)}</time>
        <Icon size={16} aria-hidden className={`mt-0.5 ${e.ok === false || e.kind === "problem" ? "text-ochre" : "text-stone"}`} />
        <div className="min-w-0">
          <p className="text-sm"><span className="font-semibold" title={what === "other" ? e.what : undefined}>{what === "other" ? auditWhat(e.what, t) : t(`tl.what.${what}`)}</span><span className="sr-only"> ({t(`tl.kind.${e.kind}`)})</span> <span className="text-xs text-stone">{who ?? <bdi>{e.who}</bdi>}</span></p>
          {text !== "" && <p className={`mt-0.5 break-words text-sm text-stone ${mono ? "font-mono text-xs" : ""}`}><bdi dir={mono ? "ltr" : "auto"}>{text}</bdi></p>}
        </div>
      </li>
    </>
  );
}

export function Timeline({ subject, t, lang, onClose }: { subject: Subject; t: T; lang: Lang; onClose: () => void }) {
  const [got, setGot] = useState<Fetched>();
  const [filter, setFilter] = useState<Filter>("all");
  const [again, setAgain] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const key = "session" in subject ? `s:${subject.session}` : `t:${subject.task}`;
  useEffect(() => {
    let live = true;
    setGot(undefined);
    void fetchTimeline(subject).then((r) => { if (live) setGot(r); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the subject
  }, [key, again]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => before?.focus();
  }, []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab") return;
    const items = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const now = useCallback(() => {
    const el = list.current;
    if (el !== null) el.scrollTo({ top: el.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);
  const view = got?.ok === true ? got.view : undefined;
  const shown = view?.entries.filter((e) => keeps(filter, e)) ?? [];
  const marks = dayMarks(shown);
  const n = view === undefined ? undefined : counts(view.entries);
  const title = t("session" in subject ? "tl.title.session" : "tl.title.task");
  return createPortal(
    <div className="fixed inset-0 z-50 bg-sunken/60" role="presentation" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onKeyDown={keys}
        className="drawer absolute inset-y-0 end-0 flex w-[min(30rem,100vw)] flex-col border-s border-hairline bg-overlay shadow-2xl">
        <header className="flex items-start justify-between gap-3 px-4 pt-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("tl.close")} title={t("tl.close")} className={`grid size-10 shrink-0 place-items-center rounded-md border border-strong hover:border-ink ${press}`}><X size={16} aria-hidden /></button>
        </header>
        <p className="px-4 pt-1 text-sm text-stone">{t("tl.viewOnly")}</p>
        <div role="group" aria-label={t("tl.filters")} className="flex flex-wrap gap-2 px-4 pt-3">
          {FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-9 rounded-full border px-3 text-sm ${press} ${filter === f ? "border-ink font-semibold" : "border-strong text-stone hover:border-ink"}`}>
              {t(`tl.f.${f}`)}{n !== undefined && <span className="ms-1.5 tabular-nums text-stone">{n[f]}</span>}
            </button>
          ))}
        </div>
        <div ref={list} className="mt-2 min-h-0 flex-1 overflow-y-auto px-4" tabIndex={-1}>
          {got === undefined && <Reading t={t} label={t("wait.read")} className="py-4" />}
          {got?.ok === false && (
            <div role="alert" className="py-4 text-sm">
              <p>{t(got.status === 404 ? "tl.unknown" : "tl.failed")}</p>
              {got.status !== 404 && <button type="button" onClick={() => setAgain((x) => x + 1)} className={`mt-2 min-h-9 rounded-md border border-strong px-3 hover:border-ink ${press}`}>{t("tl.retry")}</button>}
            </div>
          )}
          {view !== undefined && shown.length === 0 && <p className="py-4 text-sm text-stone">{t(view.entries.length === 0 ? "tl.empty" : "tl.emptyFilter")}</p>}
          {shown.length > 0 && <ol className="divide-y divide-hairline">{shown.map((e, i) => <Row key={e.ref + e.at + i} e={e} t={t} lang={lang} day={marks[i] === true} />)}</ol>}
        </div>
        <footer className="flex flex-col gap-2 border-t border-hairline px-4 py-3">
          {view?.capped === true && <p className="text-xs text-stone">{t("tl.capped", { n: view.entries.length, total: view.total })}</p>}
          {view?.entries.some((e) => e.kind === "problem") === true && <p className="text-xs text-stone">{t("tl.problemNote")}</p>}
          <button type="button" onClick={now} disabled={shown.length === 0} className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-strong px-3 text-sm hover:border-ink disabled:opacity-50 ${press}`}><ArrowDownToLine size={16} aria-hidden />{t("tl.now")}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/** The button that opens the drawer, for a session row or a task card. */
export function ReplayButton({ subject, t, lang, text = false }: { subject: Subject; t: T; lang: Lang; /** The word beside the icon (a card has room; a table row only the icon). */ text?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={t("tl.open")} aria-label={text ? undefined : t("tl.open")} aria-haspopup="dialog"
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border border-transparent text-stone hover:border-ink hover:text-ink ${text ? "min-h-9 px-2 text-xs" : "size-7 justify-center"} ${press}`}>
        <History size={14} aria-hidden />{text && t("tl.open")}
      </button>
      {open && <Timeline subject={subject} t={t} lang={lang} onClose={() => setOpen(false)} />}
    </>
  );
}
