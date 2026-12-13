// First-run card: shown on the Command page while no session and no agent company exists.
// Three ways to start, each with a command to copy. Nothing is run from here.
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import type { T } from "../lib/i18n.ts";
import { ASSISTANTS } from "../lib/prefs.ts";
import { LocalModelCard } from "./LocalModelCard.tsx";
import type { Assistant } from "../lib/prefs.ts";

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

// The chat start line from docs/chat.md: PowerShell on Windows, POSIX shells elsewhere.
const CHAT_START = /Win/i.test(navigator.userAgent)
  ? "$env:ZENARCH_CHAT = '1'; claude --dangerously-load-development-channels server:zenarch"
  : "ZENARCH_CHAT=1 claude --dangerously-load-development-channels server:zenarch";

const choice = "rounded-md border px-3 py-2 text-start text-sm transition-colors active:scale-[0.99]";

interface Props { t: T; assistant: Assistant | undefined; onPick: (a: Assistant) => void }

export function Welcome({ t, assistant, onPick }: Props) {
  return (
    <section aria-labelledby="welcome-title" className="mt-4 rounded-xl border border-hairline bg-raised">
      <header className="border-b border-hairline px-4 py-3">
        <h2 id="welcome-title" className="font-semibold">{t("welcome.title")}</h2>
        <p className="text-xs text-stone">{t("welcome.lead")}</p>
      </header>
      <div className="p-4">
        <h3 className="text-sm font-semibold">{t("welcome.pick")}</h3>
        <div role="group" aria-label={t("welcome.pick")} className="mt-2 flex flex-wrap gap-2">
          {ASSISTANTS.map((a) => (
            <button key={a} type="button" aria-pressed={assistant === a} onClick={() => onPick(a)}
              className={`${choice} ${assistant === a ? "border-ink bg-ink text-paper" : "border-strong hover:border-ink"}`}>
              {t(a === "local" ? "welcome.local" : "welcome.channels")}
            </button>
          ))}
        </div>
        {assistant === "claude-channels" && (
          <ol className="mt-4 grid gap-4 md:grid-cols-2">
            <li>
              <h4 className="text-sm font-semibold">{t("welcome.connect")}</h4>
              <p className="mt-1 text-xs text-stone">{t("welcome.connectNote")}</p>
              <CopyLine cmd="zenarch setup" t={t} />
              <CopyLine cmd="zenarch setup --yes" t={t} />
            </li>
            <li>
              <h4 className="text-sm font-semibold">{t("welcome.chat")}</h4>
              <p className="mt-1 text-xs text-stone">{t("welcome.chatNote")}</p>
              <CopyLine cmd="claude mcp add zenarch -s user -- zenarch mcp" t={t} />
              <CopyLine cmd={CHAT_START} t={t} />
            </li>
          </ol>
        )}
        {assistant === "local" && (
          <div className="mt-4">
            <p className="text-xs text-stone">{t("welcome.localNote")}</p>
            <LocalModelCard t={t} />
          </div>
        )}
        <div className="mt-4 border-t border-hairline pt-3">
          <p className="text-xs text-stone">{t("welcome.demoNote")}</p>
          <CopyLine cmd="zenarch demo" t={t} />
        </div>
      </div>
    </section>
  );
}
