// The message box (#142): auto-growing textarea, round send button, counter and shortcut hint.
// `leading` and `above` are slots for the attachment and voice buttons and the attachment chips.
import { ArrowUp, Square } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { CHAT_MAX, CHAT_WARN } from "../lib/chat.ts";
import { canSend, keyAction, textDir } from "../lib/composer.ts";
import type { T } from "../lib/i18n.ts";
import { WaitingMark } from "./WaitingMark.tsx";

interface Props {
  t: T;
  value: string;
  onChange: (text: string) => void;
  /** Sends the current text; the returned promise settles when the send is over. */
  onSend: () => Promise<void> | void;
  capable: boolean;
  busy: boolean;
  /** The chat queues a message typed while a reply runs, so busy never blocks a send (P6-163). */
  queue?: boolean;
  /** aria-label of the textarea. */
  label: string;
  /** Id of the element that describes the box (hint or reason). */
  describedBy: string;
  leading?: ReactNode;
  /** Buttons before send, on the bottom row of the box (mic, voice mode). */
  trailing?: ReactNode;
  /** The line under the box (project, model, mode). */
  footer?: ReactNode;
  above?: ReactNode;
  /** Number of stored attachments: a message may be only files. */
  files?: number;
  /** Holds sending back (for example images the local model does not take). */
  blocked?: boolean;
  /** Files pasted into the box. */
  onFiles?: (files: File[]) => void;
  /** A local reply is streaming: Stop takes the place of Send (P6-136). */
  onStop?: (() => void) | undefined;
}

export function Composer({ t, value, onChange, onSend, capable, busy, queue = false, label, describedBy, leading, trailing, footer, above, files, blocked, onFiles, onStop }: Props) {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  // A chat with a queue takes a message while a reply runs (P6-163): Enter never does nothing there.
  const state = { text: value, busy: busy && !queue, capable, ...(files !== undefined ? { files } : {}), ...(blocked !== undefined ? { blocked } : {}) };
  const go = async (): Promise<void> => {
    if (!canSend(state)) return;
    await onSend();
    box.current?.focus();
  };
  const over = value.length > CHAT_MAX;
  const ok = canSend(state);

  return (
    <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <div className={`flex flex-col rounded-2xl border bg-raised px-3 py-2 focus-within:border-ink ${capable ? "border-strong" : "border-dashed border-strong opacity-80"}`}>
        {above}
        <textarea ref={box} rows={1} value={value} disabled={!capable} dir={textDir(value)} onChange={(e) => onChange(e.target.value)}
            onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length > 0 && onFiles) { e.preventDefault(); onFiles(f); } }}
            onKeyDown={(e) => {
              const a = keyAction({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, ctrlKey: e.ctrlKey, metaKey: e.metaKey });
              if (a === "send") { e.preventDefault(); void go(); } else if (e.key === "Escape") e.currentTarget.blur();
            }}
            aria-label={label} aria-describedby={describedBy} placeholder={t("cmdbar.placeholder")}
            className="max-h-60 min-h-10 w-full resize-none overflow-y-auto bg-transparent py-2 text-sm outline-none placeholder:text-stone disabled:cursor-not-allowed" />
        <div className="flex items-center gap-1">
          {leading}
          <span className="flex-1" />
          {value.length >= CHAT_WARN && <span className={`shrink-0 text-xs tabular-nums ${over ? "text-torii" : "text-stone"}`}>{t("cmdbar.count", { n: value.length, max: CHAT_MAX })}</span>}
          {trailing}
          {onStop !== undefined && queue && value.trim() !== "" && (
            <button type="submit" disabled={!ok} aria-label={t("chat.queued.add")} title={t("chat.queued.add")}
              className="grid size-9 shrink-0 place-items-center rounded-full border border-ink text-ink outline-offset-2 transition-transform duration-150 ease-out focus-visible:outline-2 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:active:scale-100"><ArrowUp size={16} aria-hidden /></button>
          )}
          {onStop !== undefined ? (
            <button type="button" onClick={onStop} aria-label={t("ch.stop")} title={t("ch.stop")}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper outline-offset-2 transition-transform duration-150 hover:opacity-85 focus-visible:outline-2 active:scale-[0.97] motion-reduce:active:scale-100"><Square size={13} fill="currentColor" aria-hidden /></button>
          ) : (
            <button type="submit" disabled={!ok} aria-label={t(busy ? "chat.sending" : "cmdbar.send")} aria-busy={busy}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper outline-offset-2 transition-opacity hover:opacity-85 focus-visible:outline-2 disabled:cursor-not-allowed disabled:bg-ink/15 disabled:text-stone">
              {busy ? <WaitingMark silent size={20} ground="paper" label={t("chat.sending")} fallback={<ArrowUp size={16} aria-hidden />} /> : <ArrowUp size={16} aria-hidden />}
            </button>
          )}
        </div>
      </div>
      {footer}
      {capable && <p id={describedBy} className="sr-only">{t("cmdbar.hint")}</p>}
    </form>
  );
}
