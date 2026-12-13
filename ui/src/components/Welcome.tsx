// First-run card: shown on the Command page while no session and no agent company exists.
// Three ways to start, each with a command to copy. Nothing is run from here.
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import type { T } from "../lib/i18n.ts";

function CopyLine({ cmd, t }: { cmd: string; t: T }) {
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

export function Welcome({ t }: { t: T }) {
  return (
    <section aria-labelledby="welcome-title" className="mt-4 rounded-xl border border-hairline bg-raised">
      <header className="border-b border-hairline px-4 py-3">
        <h2 id="welcome-title" className="font-semibold">{t("welcome.title")}</h2>
        <p className="text-xs text-stone">{t("welcome.lead")}</p>
      </header>
      <div className="grid gap-4 p-4 md:grid-cols-3">
        <div>
          <h3 className="text-sm font-semibold">{t("welcome.demo")}</h3>
          <p className="mt-1 text-xs text-stone">{t("welcome.demoNote")}</p>
          <CopyLine cmd="zenarch demo" t={t} />
        </div>
        <div>
          <h3 className="text-sm font-semibold">{t("welcome.connect")}</h3>
          <p className="mt-1 text-xs text-stone">{t("welcome.connectNote")}</p>
          <CopyLine cmd="zenarch setup" t={t} />
          <CopyLine cmd="zenarch setup --yes" t={t} />
        </div>
        <div>
          <h3 className="text-sm font-semibold">{t("welcome.chat")}</h3>
          <p className="mt-1 text-xs text-stone">{t("welcome.chatNote")}</p>
          <CopyLine cmd="claude --dangerously-load-development-channels server:zenarch" t={t} />
        </div>
      </div>
    </section>
  );
}
