// New Claude Code chat (#162): pick a folder, start the chat, wait for the new session, select it. No terminal words in the normal
// path: the allowed channel starts in the background. When Claude chat cannot answer here, one plain sentence and the way to a model
// on this computer; the terminal path is only behind "Advanced: Claude in a terminal".
import { FolderOpen, MessageSquarePlus, Terminal } from "lucide-react";
import { useLaunch } from "../hooks/useLaunch.ts";
import { openConnect } from "../lib/connect-call.ts";
import type { T } from "../lib/i18n.ts";
import { CopyLine } from "./CopyLine.tsx";
import { Dialog } from "./Dialog.tsx";

const btn = "flex min-h-10 items-center gap-2 rounded-md border border-strong px-3 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";

interface Props { t: T; noticeSeen: boolean; onNoticeSeen: () => void; onReady: (id: string) => void; onClose: () => void }

/** Claude chat cannot answer here: the sentence, the way to a local model, and the advanced path folded away. */
function Unavailable({ t, onUse, onAdvanced, again, busy }: { t: T; onUse: () => void; onAdvanced: () => void; again?: () => void; busy: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="text-sm">{t("launch.timeout")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onUse} className="min-h-10 rounded-md border border-ink bg-ink px-4 text-sm font-semibold text-paper transition-transform active:scale-[0.97]">{t("cs.claude.unavail.go")}</button>
        {again !== undefined && <button type="button" onClick={again} className={btn}>{t("launch.retry")}</button>}
      </div>
      <details className="text-sm text-stone">
        <summary className="flex min-h-10 cursor-pointer items-center underline underline-offset-4">{t("launch.adv")}</summary>
        <p className="mt-1">{t("launch.adv.note")}</p>
        <p className="mt-1 rounded-md border border-hairline bg-sunken px-3 py-2">{t("launch.notice")}</p>
        <p className="mt-1">{t("launch.details")}</p>
        <button type="button" onClick={onAdvanced} disabled={busy} className={`${btn} mt-2 text-ink`}><Terminal size={16} aria-hidden />{t("launch.adv.go")}</button>
      </details>
    </div>
  );
}

export function NewChatDialog({ t, noticeSeen, onNoticeSeen, onReady, onClose }: Props) {
  const l = useLaunch(onReady);
  const folders = l.info?.folders ?? [];
  const busy = l.phase === "opening" || l.picking;
  const go = () => { onNoticeSeen(); l.open(); };
  const useModel = () => { onClose(); openConnect(); };
  return (
    <Dialog title={t("launch.title")} closeLabel={t("chat.close")} onClose={onClose}>
      {l.phase === "copy" && l.copy !== undefined ? (
        <div><p className="text-sm">{t("launch.noTerminal")}</p><CopyLine cmd={l.copy} t={t} /></div>
      ) : l.phase === "advanced" || l.phase === "timeout" ? (
        <Unavailable t={t} onUse={useModel} onAdvanced={() => l.open(true)} busy={busy} {...(l.phase === "timeout" ? { again: l.retry } : {})} />
      ) : l.phase === "waiting" ? (
        <p role="status" className="text-sm">{t(l.minimized ? "launch.waiting" : "launch.notice")}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {l.info !== undefined && l.info.terminal === null ? (
            <div><p className="text-sm">{t("launch.noTerminal")}</p><CopyLine cmd={l.info.command} t={t} /></div>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-sm">{t("launch.folder")}
                <select dir="ltr" value={l.folder} onChange={(e) => l.setFolder(Number(e.target.value))} disabled={folders.length === 0}
                  className="min-h-10 w-full rounded-md border border-strong bg-paper px-3 text-sm focus-visible:outline-2 focus-visible:outline-torii">
                  {folders.length === 0 && <option value={0}>{t("launch.noFolder")}</option>}
                  {folders.map((f, i) => <option key={f} value={i}>{f}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={l.choose} disabled={busy} className={btn}><FolderOpen size={16} aria-hidden />{t("launch.choose")}</button>
                {l.picking && <p role="status" className="text-xs text-stone">{t("launch.choosing")}</p>}
              </div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={go} disabled={busy || folders.length === 0 || l.info === undefined}
                  className="flex min-h-10 items-center gap-2 rounded-md border border-ink bg-ink px-4 text-sm text-paper disabled:cursor-not-allowed disabled:opacity-50">
                  <MessageSquarePlus size={16} aria-hidden />{t("launch.open")}
                </button>
                {l.phase === "opening" && <p role="status" className="text-xs text-stone">{t("launch.opening")}</p>}
              </div>
            </>
          )}
          {l.error !== undefined && <p role="alert" className="text-sm text-torii">{t("launch.failed", { why: l.error })}</p>}
        </div>
      )}
    </Dialog>
  );
}
