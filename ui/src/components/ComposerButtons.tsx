// The paperclip and the microphone of the composer (#142). Both are real buttons: Tab, Enter and Space work.
import { Mic, Paperclip } from "lucide-react";
import { useRef } from "react";
import { ACCEPT } from "../lib/attachments.ts";
import type { T } from "../lib/i18n.ts";

const BTN = "grid size-10 shrink-0 place-items-center rounded-full text-stone outline-offset-2 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";

export function AttachButton({ t, onFiles, disabled }: { t: T; onFiles: (files: File[]) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => input.current?.click()} aria-label={t("attach.add")} title={t("attach.add")} className={BTN}>
        <Paperclip size={18} aria-hidden />
      </button>
      <input ref={input} type="file" multiple accept={ACCEPT} tabIndex={-1} aria-hidden className="hidden"
        onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
    </>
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
