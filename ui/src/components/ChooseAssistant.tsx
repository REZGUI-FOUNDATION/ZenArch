// First screen (#162): choose your assistant. Shown while no choice is saved, even when sessions exist.
import { useState } from "react";
import type { T } from "../lib/i18n.ts";
import { chatStartLine } from "../lib/newchat.ts";
import type { Assistant } from "../lib/prefs.ts";
import { CopyLine } from "./CopyLine.tsx";
import { LocalModelCard } from "./LocalModelCard.tsx";
import { NewChatDialog } from "./NewChatDialog.tsx";

const card = "rounded-md border px-3 py-2 text-start text-sm transition-colors active:scale-[0.99]";
const primary = "min-h-10 rounded-md border border-ink bg-ink px-4 text-sm text-paper";

interface Props { t: T; noticeSeen: boolean; onNoticeSeen: () => void; onPick: (a: Assistant, session?: string) => void }

export function ChooseAssistant({ t, noticeSeen, onNoticeSeen, onPick }: Props) {
  const [which, setWhich] = useState<Assistant>("claude-channels");
  const [launch, setLaunch] = useState(false);
  return (
    <section aria-labelledby="choose-title" className="mx-auto my-6 max-w-3xl rounded-xl border border-hairline bg-raised">
      <header className="border-b border-hairline px-4 py-3">
        <h1 id="choose-title" className="font-semibold">{t("choose.title")}</h1>
        <p className="text-xs text-stone">{t("choose.lead")}</p>
      </header>
      <div className="p-4">
        <div role="group" aria-label={t("choose.title")} className="flex flex-wrap gap-2">
          {(["claude-channels", "local"] as const).map((a) => (
            <button key={a} type="button" aria-pressed={which === a} onClick={() => setWhich(a)}
              className={`${card} ${which === a ? "border-ink bg-ink text-paper" : "border-strong hover:border-ink"}`}>{t(a === "local" ? "welcome.local" : "welcome.channels")}</button>
          ))}
        </div>
        {which === "claude-channels" ? (
          <div className="mt-4">
            <p className="text-sm">{t("choose.claudeNote")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setLaunch(true)} className={primary}>{t("choose.start")}</button>
              <button type="button" onClick={() => onPick("claude-channels")} className="min-h-10 rounded-md border border-strong px-4 text-sm hover:border-ink">{t("choose.use")}</button>
            </div>
            <details className="mt-4">
              <summary className="min-h-10 cursor-pointer text-sm">{t("choose.skip")}</summary>
              <CopyLine cmd="zenarch setup --yes" t={t} />
              <CopyLine cmd="claude mcp add zenarch -s user -- zenarch mcp" t={t} />
              <CopyLine cmd={chatStartLine(navigator.userAgent)} t={t} />
            </details>
          </div>
        ) : (
          <div className="mt-4">
            <p className="mb-2 text-xs text-stone">{t("welcome.localNote")}</p>
            <LocalModelCard t={t} />
            <button type="button" onClick={() => onPick("local")} className={primary}>{t("choose.useLocal")}</button>
          </div>
        )}
      </div>
      {launch && <NewChatDialog t={t} noticeSeen={noticeSeen} onNoticeSeen={onNoticeSeen} onClose={() => setLaunch(false)}
        onReady={(id) => onPick("claude-channels", id)} />}
    </section>
  );
}
