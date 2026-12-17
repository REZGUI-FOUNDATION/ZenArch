// The conversation view (#142): bubbles with sender and time, copy, waiting dots, failed sends with
// Retry and Edit, and auto-scroll that never fights a reader who scrolled up. Text is shown as text.
import { ArrowDown, Check, Copy, RotateCcw, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../lib/chat.ts";
import { clock } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { SentFiles } from "./AttachChips.tsx";
import { Markdown } from "./Markdown.tsx";
import { WaitingMark } from "./WaitingMark.tsx";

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
  onRetry: () => void;
  onEdit: () => void;
  /** In the panel: the log takes the room that is left and scrolls inside it. The full page keeps a reading width. */
  fill?: boolean | "wide";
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
function Dots({ t }: { t: T }) {
  return <WaitingMark size={22} label={t("chat.waiting")} what={t("wait.reply.slow")} late={t("wait.late")} className="min-h-6" />;
}

function Bubble({ t, lang, m, sender }: { t: T; lang: Lang; m: ChatMessage; sender: string }) {
  const mine = m.dir === "in";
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
    </li>
  );
}

export function ChatLog({ t, lang, scope, messages, senderOut, waiting, streaming, failed, onRetry, onEdit, fill = false }: Props) {
  const list = useRef<HTMLOListElement>(null);
  const [away, setAway] = useState(false);
  const toEnd = (): void => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; setAway(false); };
  const onScroll = (): void => { const el = list.current; if (el) setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 80); };
  useEffect(toEnd, [scope]);
  useEffect(() => { if (!away) toEnd(); }, [messages.length, streaming, waiting, failed]);

  return (
    <div className={`relative ${fill ? "flex min-h-0 flex-1 flex-col" : ""}`}>
      <ol ref={list} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions" tabIndex={0} aria-label={t("chat.title", { name: senderOut })}
        className={`flex flex-col gap-3 overflow-y-auto py-3 text-sm outline-offset-[-2px] focus-visible:outline-2 ${fill ? `min-h-0 flex-1 ${fill === "wide" ? "px-[max(1rem,calc((100%-44rem)/2))]" : "px-4"}` : "max-h-[45vh] px-4 sm:max-h-[50vh]"}`}>
        {messages.length === 0 && streaming === undefined && !failed && <li className="text-stone">{t("chat.empty")}</li>}
        {messages.map((m) => <Bubble key={m.id} t={t} lang={lang} m={m} sender={senderOut} />)}
        {streaming !== undefined && (
          <li className="flex flex-col items-start">
            <span className="text-xs text-stone">{senderOut}</span>
            {streaming === "" ? <Dots t={t} /> : <div data-md dir="auto" className="w-full break-words text-sm"><Markdown text={streaming} t={t} /></div>}
          </li>
        )}
        {streaming === undefined && waiting && <li className="flex flex-col items-start"><Dots t={t} /></li>}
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
