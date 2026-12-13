// Header of the conversation (#142): who you talk to and, for a Claude session, its working folder
// with "Open folder" (the server opens it) and "Copy path".
import { Check, Copy, FolderOpen } from "lucide-react";
import { useRef, useState } from "react";
import { openFolder } from "../lib/chat.ts";
import type { T } from "../lib/i18n.ts";

const BTN = "grid size-10 shrink-0 place-items-center rounded-md text-stone outline-offset-0 hover:bg-ink/5 hover:text-ink focus-visible:outline-2";

export function ChatHeader({ t, title, session, cwd }: { t: T; title: string; session?: string; cwd: string | null }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const timer = useRef<number | undefined>(undefined);
  const copy = (): void => {
    if (cwd === null) return;
    void navigator.clipboard.writeText(cwd).then(() => {
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
    }, () => undefined);
  };
  const open = async (): Promise<void> => {
    if (session === undefined) return;
    const r = await openFolder(session);
    setError(r.ok ? undefined : t("chat.folderFailed", { why: r.why ?? t("chat.offline") }));
  };
  return (
    <header className="border-b border-hairline px-3 py-1">
      <div className="flex min-h-10 items-center gap-2">
        <h3 className="shrink-0 text-sm font-medium">{title}</h3>
        {cwd !== null && (
          <>
            {/* dir="rtl" on the clipped box shows the end of a long path; the inner bdi keeps its own order. */}
            <span dir="ltr" title={cwd} aria-label={t("chat.folder")} className="min-w-0 flex-1 truncate text-xs text-stone [direction:rtl] text-left">
              <bdi>{cwd}</bdi>
            </span>
            <button type="button" onClick={() => void open()} aria-label={t("chat.openFolder")} title={t("chat.openFolder")} className={BTN}><FolderOpen size={16} aria-hidden /></button>
            <button type="button" onClick={copy} aria-label={t(copied ? "chat.copied" : "chat.copyPath")} title={t("chat.copyPath")} aria-live="polite" className={BTN}>
              {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            </button>
          </>
        )}
      </div>
      {error !== undefined && <p role="alert" className="pb-1 text-xs text-torii">{error}</p>}
    </header>
  );
}
