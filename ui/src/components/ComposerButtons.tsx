// The paperclip and the microphone of the composer (#142). Both are real buttons: Tab, Enter and Space work.
import { ChevronRight, Mic, Paperclip, Plus, ShieldCheck, Slash, SquarePen } from "lucide-react";
import type { Mode } from "../lib/claude-choice.ts";
import type { Key } from "../lib/i18n.ts";
import { ModeList } from "./ModeMenu.tsx";
import { useRef, useState } from "react";
import { ACCEPT } from "../lib/attachments.ts";
import type { T } from "../lib/i18n.ts";

const BTN = "grid size-10 shrink-0 place-items-center rounded-full text-stone outline-offset-2 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";

/** The + of the box (P1-033): a small menu with "Attach files" and the commands that come later. */
export function AttachButton({ t, onFiles, disabled, onNewChat, mode, onMode }: { t: T; onFiles: (files: File[]) => void; /** Attaching is off (no chat to send to). */ disabled: boolean; onNewChat: () => void; mode: Mode | undefined; onMode: (m: Mode | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [modes, setModes] = useState(false);
  const item = "flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm";
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" onClick={() => { setOpen((o) => !o); setModes(false); }} aria-haspopup="menu" aria-expanded={open} aria-label={t("plus.menu")} title={t("plus.menu")} className={BTN}>
        <Plus size={18} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute bottom-full start-0 z-40 mb-2 w-72 rounded-lg border border-hairline bg-overlay p-1 shadow-xl">
          <button type="button" role="menuitem" autoFocus onClick={() => { setOpen(false); onNewChat(); }} className={`${item} hover:bg-ink/5`}>
            <SquarePen size={16} aria-hidden />{t("chat.new")}
          </button>
          <button type="button" role="menuitem" disabled={disabled} onClick={() => { setOpen(false); input.current?.click(); }} className={`${item} hover:bg-ink/5 disabled:cursor-not-allowed disabled:text-stone/60 disabled:hover:bg-transparent`}>
            <Paperclip size={16} aria-hidden />{t("attach.add")}
          </button>
          <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={modes} onClick={() => setModes((m) => !m)} className={`${item} hover:bg-ink/5 ${modes ? "bg-ink/5" : ""}`}>
            <ShieldCheck size={16} aria-hidden /><span className="flex-1">{t("footer.mode")}</span>
            <span className="text-xs text-stone">{t(`mode.${mode ?? "default"}` as Key)}</span><ChevronRight size={14} aria-hidden className="rtl:rotate-180" />
          </button>
          {modes && (
            <div role="menu" aria-label={t("footer.mode")} className="absolute bottom-0 start-full z-40 ms-1 w-64 rounded-lg border border-hairline bg-overlay p-1 shadow-xl">
              <ModeList t={t} value={mode} onPick={(m) => { setOpen(false); setModes(false); onMode(m); }} />
            </div>
          )}
          <div role="menuitem" aria-disabled="true" className={`${item} cursor-not-allowed text-stone/60`}>
            <Slash size={16} aria-hidden /><span className="flex-1">{t("plus.commands")}</span><span className="text-[10px]">{t("soon.phase", { n: 3 })}</span>
          </div>
        </div>
      )}
      <input ref={input} type="file" multiple accept={ACCEPT} tabIndex={-1} aria-hidden className="hidden"
        onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
    </div>
  );
}

/** Dictation: speech to text in the box. Shown even before it is turned on: the first click asks once, with the privacy notice (#142). */
export function MicButton({ t, listening, onToggle, disabled, on, onTurnOn }: { t: T; listening: boolean; onToggle: () => void; disabled: boolean; /** Dictation is on in Settings. */ on: boolean; onTurnOn: () => void }) {
  const [ask, setAsk] = useState(false);
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAsk(false); }}
      onKeyDown={(e) => { if (e.key === "Escape" && ask) { e.stopPropagation(); setAsk(false); } }}>
      <button type="button" disabled={disabled} onClick={() => (on ? onToggle() : setAsk((a) => !a))} aria-pressed={listening} aria-expanded={on ? undefined : ask}
        aria-label={t(listening ? "voice.stop" : "voice.start")} title={t(listening ? "voice.stop" : "voice.start")}
        className={`${BTN} relative ${listening ? "bg-ink/5 text-ink" : ""}`}>
        <Mic size={18} aria-hidden />
        {listening && <span aria-hidden className="absolute end-1.5 top-1.5 size-2 rounded-full bg-red-600 animate-pulse motion-reduce:animate-none" />}
      </button>
      {ask && (
        <div role="dialog" aria-label={t("voice.title")} className="absolute bottom-full end-0 z-40 mb-2 w-72 rounded-lg border border-hairline bg-overlay p-3 text-xs shadow-xl">
          <p>{t("voice.notice")}</p>
          <button type="button" autoFocus onClick={() => { setAsk(false); onTurnOn(); }} className="mt-2 min-h-9 rounded-md bg-ink px-3 text-sm text-paper focus-visible:outline-2">{t("voice.turnOn")}</button>
        </div>
      )}
    </div>
  );
}
