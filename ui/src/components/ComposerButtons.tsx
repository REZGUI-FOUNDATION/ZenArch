// The paperclip and the microphone of the composer (#142). Both are real buttons: Tab, Enter and Space work.
import { Mic, Paperclip, Plus, Slash } from "lucide-react";
import { useRef, useState } from "react";
import { ACCEPT } from "../lib/attachments.ts";
import type { T } from "../lib/i18n.ts";

const BTN = "grid size-10 shrink-0 place-items-center rounded-full text-stone outline-offset-2 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";

/** The + of the box (P1-033): a small menu with "Attach files" and the commands that come later. */
export function AttachButton({ t, onFiles, disabled }: { t: T; onFiles: (files: File[]) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const item = "flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm";
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={t("plus.menu")} title={t("plus.menu")} className={BTN}>
        <Plus size={18} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute bottom-full start-0 z-40 mb-2 w-60 rounded-lg border border-hairline bg-overlay p-1 shadow-xl">
          <button type="button" role="menuitem" autoFocus onClick={() => { setOpen(false); input.current?.click(); }} className={`${item} hover:bg-ink/5`}>
            <Paperclip size={16} aria-hidden />{t("attach.add")}
          </button>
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

export function MicButton({ t, listening, onToggle, disabled }: { t: T; listening: boolean; onToggle: () => void; disabled: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onToggle} aria-pressed={listening} aria-label={t(listening ? "voice.stop" : "voice.start")} title={t(listening ? "voice.stop" : "voice.start")}
      className={`${BTN} relative ${listening ? "bg-ink/5 text-ink" : ""}`}>
      <Mic size={18} aria-hidden />
      {listening && <span aria-hidden className="absolute end-1.5 top-1.5 size-2 rounded-full bg-red-600 animate-pulse motion-reduce:animate-none" />}
    </button>
  );
}
