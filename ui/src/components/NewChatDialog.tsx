// New Claude Code chat (#162): pick a folder, open the terminal, wait for the new session, select it.
import { FolderOpen, Terminal } from "lucide-react";
import { useLaunch } from "../hooks/useLaunch.ts";
import type { T } from "../lib/i18n.ts";
import { CopyLine } from "./CopyLine.tsx";
import { Dialog } from "./Dialog.tsx";

const btn = "flex min-h-10 items-center gap-2 rounded-md border border-strong px-3 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";

interface Props { t: T; noticeSeen: boolean; onNoticeSeen: () => void; onReady: (id: string) => void; onClose: () => void }

export function NewChatDialog({ t, noticeSeen, onNoticeSeen, onReady, onClose }: Props) {
  const l = useLaunch(onReady);
  const folders = l.info?.folders ?? [];
  const busy = l.phase === "opening" || l.picking;
  const notice = l.info?.terminal !== null; // always: Claude Code asks to accept its warning at every start
  const go = () => { onNoticeSeen(); l.open(); };
  return (
    <Dialog title={t("launch.title")} closeLabel={t("chat.close")} onClose={onClose}>
      {l.phase === "copy" && l.copy !== undefined ? (
        <div><p className="text-sm">{t("launch.noTerminal")}</p><CopyLine cmd={l.copy} t={t} /></div>
      ) : l.phase === "waiting" || l.phase === "timeout" ? (
        <div>
          <p role="status" className="text-sm">{t(l.phase === "waiting" ? "launch.waiting" : "launch.timeout")}</p>
          {l.phase === "timeout" && <button type="button" onClick={l.retry} className={`${btn} mt-3`}>{t("launch.retry")}</button>}
        </div>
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
              {notice && <p className="rounded-md border border-hairline bg-sunken px-3 py-2 text-sm">{t("launch.notice")}</p>}
              <div className="flex items-center gap-3">
                <button type="button" onClick={go} disabled={busy || folders.length === 0 || l.info === undefined}
                  className="flex min-h-10 items-center gap-2 rounded-md border border-ink bg-ink px-4 text-sm text-paper disabled:cursor-not-allowed disabled:opacity-50">
                  <Terminal size={16} aria-hidden />{t("launch.open")}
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
