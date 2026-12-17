// Settings row (#142): delete every chat upload. The first click arms the button, the second one deletes.
import { useState } from "react";
import { clearUploads } from "../lib/attachments.ts";
import type { T } from "../lib/i18n.ts";
import { whyWords } from "../lib/why.ts";

export function ClearUploads({ t }: { t: T }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();
  const click = async (): Promise<void> => {
    if (!armed) { setArmed(true); setNote(undefined); return; }
    setBusy(true);
    const r = await clearUploads();
    setBusy(false);
    setArmed(false);
    setNote(r.ok ? { bad: false, text: t("attach.cleared", { n: r.removed }) } : { bad: true, text: t("attach.clearFailed", { why: r.why === undefined ? t("chat.offline") : whyWords(r.why, t) }) });
  };
  return (
    <div className="border-b border-hairline py-5">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => void click()} onBlur={() => setArmed(false)}
          className={`min-h-10 rounded-md border px-3 py-1.5 text-sm disabled:opacity-50 ${armed ? "border-torii text-torii" : "border-strong hover:border-ink"}`}>
          {t(armed ? "attach.clearConfirm" : "attach.clear")}
        </button>
        {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`text-sm ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
      </div>
      <p className="mt-2 text-xs text-stone">{t("attach.clearHint")}</p>
    </div>
  );
}
