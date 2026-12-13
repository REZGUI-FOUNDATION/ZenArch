// Settings row (#142): voice dictation, off by default, with the plain notice about the browser's speech service.
import type { T } from "../lib/i18n.ts";
import { speechSupported } from "../lib/voice.ts";
import type { SpeechHost } from "../lib/voice.ts";

export function VoiceSetting({ t, on, onChange }: { t: T; on: boolean; onChange: (on: boolean) => void }) {
  const supported = speechSupported(window as unknown as SpeechHost);
  return (
    <fieldset className="border-b border-hairline py-5" aria-describedby="voice-note">
      <legend className="float-start w-48 pe-4 font-semibold">{t("voice.title")}</legend>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" role="switch" className="size-4 accent-ink" checked={on} onChange={(e) => onChange(e.target.checked)} />
        {t("voice.use")}
      </label>
      <p id="voice-note" className="mt-2 text-xs text-stone">{t("voice.notice")}</p>
      {!supported && <p className="mt-1 text-xs text-stone">{t("voice.unsupported")}</p>}
    </fieldset>
  );
}
