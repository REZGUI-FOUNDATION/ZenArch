// The conversation view (#142): bubbles with sender and time, copy, waiting dots, failed sends with
// Retry and Edit, and auto-scroll that never fights a reader who scrolled up. Text is shown as text.
import { ArrowDown, Check, Copy, Play, RotateCcw, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../lib/chat.ts";
import { checkOf } from "../lib/check-card.ts";
import { clock } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { SentFiles } from "./AttachChips.tsx";
import type { ReactNode } from "react";
import { ActionButton } from "./ActionButton.tsx";
import { CheckCard } from "./CheckCard.tsx";
import { Markdown } from "./Markdown.tsx";
import { WaitingMark } from "./WaitingMark.tsx";
import { Decisions } from "./Decisions.tsx";
import type { Decision } from "../lib/decisions.ts";
import { WorkStatus } from "./WorkStatus.tsx";
import type { Activity } from "../lib/work-status.ts";

export interface Failed { text: string }

interface Props {
  t: T;
  lang: Lang;
  /** Changes when the conversation changes (session or target): scroll to the end again. */
  scope: string;
  messages: ChatMessage[];
  senderOut: string;
  waiting: boolean;
  /** The reply as it streams in (local model), or undefined. */
  streaming?: string | undefined;
  failed?: Failed | undefined;
  /** Headless Claude: the last reply was cut off; Continue resumes the same Claude session (P6-163). */
  onContinue?: (() => void) | undefined;
  onRetry: () => void;
  onEdit: () => void;
  /** In the panel: the log takes the room that is left and scrolls inside it. The full page keeps a reading width. */
  fill?: boolean | "wide";
  /** The starter questions, shown under the last message while the person has said nothing (P6-134). */
  starters?: { keys: Key[]; onPick: (text: string) => void } | undefined;
  /** The button a reply suggested, by the id of the reply (P6-136). */
  actions?: Readonly<Record<string, string>> | undefined;
  /** One card at the end of the conversation (the gateway offer). */
  tail?: ReactNode;
  /** Claude is the target: the real reason a reply is late (from the session's proven state) and the one button that helps. */
  why?: { text: string; action?: { label: string; run: () => void } } | undefined;
  /** The permission requests of the reply that runs (P6-163): their cards, answered here, and the way to Needs you. */
  asks?: { list: Decision[]; onNeeds: () => void } | undefined;
  /** Headless Claude: what it is doing now and when it last gave a sign (P6-163). The line replaces the timed "slow" words. */
  work?: { activity: Activity | undefined; heardAt: number | undefined } | undefined;
}

const ICON = "grid size-10 place-items-center rounded-md text-stone outline-offset-0 hover:bg-ink/5 hover:text-ink focus-visible:outline-2";

function CopyButton({ t, text }: { t: T; text: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const copy = (): void => {
    void navigator.clipboard.writeText(text).then(() => {
      setDone(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), 1500);
    }, () => undefined);
  };
  return (
    <button type="button" onClick={copy} aria-label={t(done ? "chat.copied" : "chat.copyMsg")} title={t("chat.copyMsg")}
      className={`${ICON} opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 max-sm:opacity-60`}>
      {done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
    </button>
  );
}

/** From send to the first word: the moving mark, after 300 ms (P6-146). */
function Dots({ t, why }: { t: T; why?: Props["why"] }) {
  return (
    <span className="flex flex-col items-start gap-2">
      <WaitingMark size={22} label={t("chat.waiting")} what={why?.text ?? t("wait.reply.slow")} late={why?.text ?? t("wait.late")} className="min-h-6" />
      {why?.action !== undefined && <button type="button" onClick={why.action.run} className="min-h-10 rounded-full border border-strong px-3.5 text-sm text-ink transition-transform active:scale-[0.97]">{why.action.label}</button>}
    </span>
  );
}

/** A message written a moment ago slides in; an old one is simply there. */
const isFresh = (m: ChatMessage): boolean => Date.now() - Date.parse(m.at) < 15_000;

function Bubble({ t, lang, m, sender, action, onContinue }: { t: T; lang: Lang; m: ChatMessage; sender: string; action?: string | undefined; onContinue?: (() => void) | undefined }) {
  const mine = m.dir === "in";
  const check = checkOf(m);
  if (check !== undefined) return <li className="flex flex-col items-start"><CheckCard t={t} rows={check} fresh={isFresh(m)} /></li>;
  return (
    <li className={`group flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <div className="flex items-center gap-2 text-xs text-stone">
        <span>{mine ? t("chat.you") : sender}</span>
        <time dateTime={m.at}><bdi>{clock(m.at, lang)}</bdi></time>
        <CopyButton t={t} text={m.text} />
      </div>
      <div className={mine ? "max-w-[85%] rounded-2xl bg-ink/5 px-3 py-2" : "w-full"}>
        {mine
          ? <div dir="auto" className="whitespace-pre-wrap break-words text-sm">{m.text}</div>
          : <div data-md dir="auto" className="break-words text-sm"><Markdown text={m.text} t={t} /></div>}
      </div>
      {m.files !== undefined && m.files.length > 0 && <SentFiles t={t} files={m.files} />}
      {action !== undefined && <ActionButton t={t} id={action} />}
      {m.cut === true && <CutMark t={t} onContinue={onContinue} />}
    </li>
  );
}

/** Under a reply that stopped before its end: say so plainly, and offer the one way on (P6-163, audit item 2.1). */
function CutMark({ t, onContinue }: { t: T; onContinue?: (() => void) | undefined }) {
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-dashed border-hairline pt-1.5 text-xs text-stone">
      <span>{t("chat.cut")}</span>
      {onContinue !== undefined && <button type="button" onClick={onContinue} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-ink px-3.5 text-sm font-semibold text-ink transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100"><Play size={14} aria-hidden />{t("chat.continue")}</button>}
    </div>
  );
}

export function ChatLog({ t, lang, scope, messages, senderOut, waiting, streaming, failed, onContinue, onRetry, onEdit, fill = false, starters, actions, tail, why, work, asks }: Props) {
  // A permission wait says so with its button; otherwise headless Claude says what it is doing.
  const live = work !== undefined && why === undefined ? <WorkStatus t={t} activity={work.activity} heardAt={work.heardAt} /> : undefined;
  const list = useRef<HTMLOListElement>(null);
  const [away, setAway] = useState(false);
  const toEnd = (): void => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; setAway(false); };
  const onScroll = (): void => { const el = list.current; if (el) setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 80); };
  useEffect(toEnd, [scope]);
  useEffect(() => { if (!away) toEnd(); }, [messages.length, streaming, waiting, failed]);
  // A card that asks something (the gateway offer) is brought into view even when the reader had scrolled up.
  const asking = tail !== undefined && tail !== null;
  const cards = asks?.list.length ?? 0;
  useEffect(() => { if (asking || cards > 0) toEnd(); }, [asking, cards]);

  return (
    <div className={`relative ${fill ? "flex min-h-0 flex-1 flex-col" : ""}`}>
      <ol ref={list} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions" tabIndex={0} aria-label={t("chat.title", { name: senderOut })}
        className={`flex flex-col gap-3 overflow-y-auto py-3 text-sm outline-offset-[-2px] focus-visible:outline-2 ${fill ? `min-h-0 flex-1 ${fill === "wide" ? "px-[max(1rem,calc((100%-44rem)/2))]" : "px-4"}` : "max-h-[45vh] px-4 sm:max-h-[50vh]"}`}>
        {messages.length === 0 && streaming === undefined && !failed && <li className="text-stone">{t("chat.empty")}</li>}
        {messages.map((m, i) => <Bubble key={m.id} t={t} lang={lang} m={m} sender={senderOut} action={actions?.[m.id]} onContinue={i === messages.length - 1 ? onContinue : undefined} />)}
        {streaming !== undefined && (
          <li className="flex flex-col items-start">
            <span className="text-xs text-stone">{senderOut}</span>
            {streaming === "" ? live ?? <Dots t={t} why={why} /> : <><div data-md dir="auto" className="w-full break-words text-sm"><Markdown text={streaming} t={t} /></div>{live}</>}
          </li>
        )}
        {asks !== undefined && asks.list.length > 0 && (
          <>
            <Decisions list={asks.list} t={t} inline />
            <li><button type="button" onClick={asks.onNeeds} className="min-h-10 text-xs text-stone underline underline-offset-4 hover:text-ink">{t("wait.why.permission.go")}</button></li>
          </>
        )}
        {tail !== undefined && tail !== null && <li className="flex flex-col items-start">{tail}</li>}
        {starters !== undefined && starters.keys.length > 0 && streaming === undefined && (
          <li className="arrive flex flex-col gap-2" style={{ transitionDelay: "500ms" }}>
            <span>{t("cs.starter.lead")}</span>
            <span className="flex flex-wrap gap-2">
              {starters.keys.map((k) => <button key={k} type="button" onClick={() => starters.onPick(t(k))} className="min-h-10 rounded-full border border-strong px-3.5 text-sm transition-transform active:scale-[0.97] motion-reduce:active:scale-100">{t(k)}</button>)}
            </span>
          </li>
        )}
        {streaming === undefined && waiting && <li className="flex flex-col items-start"><Dots t={t} why={why} /></li>}
        {failed && (
          <li className="group flex flex-col items-end">
            <div className="max-w-[85%] rounded-2xl border border-torii px-3 py-2">
              <div dir="auto" className="whitespace-pre-wrap break-words text-sm">{failed.text}</div>
            </div>
            <div className="flex flex-wrap items-center gap-1 text-xs text-torii">
              <span role="alert">{t("chat.notSent")}</span>
              <button type="button" onClick={onRetry} className="inline-flex min-h-10 items-center gap-1 rounded-md px-2 underline outline-offset-0 focus-visible:outline-2"><RotateCcw size={12} aria-hidden />{t("chat.retry")}</button>
              <button type="button" onClick={onEdit} className="inline-flex min-h-10 items-center gap-1 rounded-md px-2 underline outline-offset-0 focus-visible:outline-2"><Pencil size={12} aria-hidden />{t("chat.edit")}</button>
              <CopyButton t={t} text={failed.text} />
            </div>
          </li>
        )}
      </ol>
      {away && (
        <button type="button" onClick={toEnd}
          className="absolute bottom-2 start-1/2 inline-flex min-h-10 -translate-x-1/2 items-center gap-1 rounded-full border border-strong bg-raised px-3 text-xs shadow-sm outline-offset-2 focus-visible:outline-2 rtl:translate-x-1/2">
          <ArrowDown size={14} aria-hidden />{t("chat.jump")}
        </button>
      )}
    </div>
  );
}
