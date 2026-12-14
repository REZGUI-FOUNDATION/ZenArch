// A command in a box with a Copy button. Nothing is run from here.
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import type { T } from "../lib/i18n.ts";

export function CopyLine({ cmd, t }: { cmd: string; t: T }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(cmd).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }, () => undefined);
  };
  return (
    <div className="mt-2 flex items-center gap-2 rounded-md border border-hairline bg-sunken px-3 py-1.5">
      <code dir="ltr" className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs">{cmd}</code>
      <button type="button" onClick={copy} aria-label={`${t("welcome.copy")}: ${cmd}`}
        className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs text-stone hover:text-ink active:scale-[0.97]">
        {done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        <span aria-live="polite">{done ? t("welcome.copied") : t("welcome.copy")}</span>
      </button>
    </div>
  );
}
