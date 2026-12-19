// The certificate part of Settings > Phone (P6-121): the two file paths for HTTPS on the phone's door, set or cleared by
// the human on the PC. The server reads the files to check that they work together; only the paths come back here.
import { useState } from "react";
import type { T } from "../lib/i18n.ts";
import { setPhoneTls, TLS_HOW } from "../lib/phone.ts";
import type { PhoneResult, PhoneView } from "../lib/phone.ts";
import { whyWords } from "../lib/why.ts";

const button = "min-h-9 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-11";
const field = "min-h-9 w-full rounded-md border border-strong bg-paper px-2 font-mono text-xs max-sm:min-h-11";

export function PhoneTls({ view, onSaved, t }: { view: PhoneView; onSaved: (v: PhoneView) => void; t: T }) {
  const saved = view.settings.cert !== undefined;
  const [cert, setCert] = useState(view.settings.cert ?? "");
  const [key, setKey] = useState(view.settings.key ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();
  const run = async (files: { cert: string; key: string } | null) => {
    setBusy(true);
    const r: PhoneResult<PhoneView> = await setPhoneTls(files);
    setBusy(false);
    if (!r.ok) return setNote({ bad: true, text: t("phone.failed", { why: whyWords(r.why, t) }) });
    setCert(r.value.settings.cert ?? "");
    setKey(r.value.settings.key ?? "");
    setNote({ bad: false, text: t(files === null ? "phone.tls.cleared" : "phone.tls.saved") });
    onSaved(r.value);
  };
  return (
    <details className="mt-4">
      <summary className="cursor-pointer py-1 text-sm font-semibold">{t("phone.tls.title")} <span className="font-normal text-stone">{t(saved ? "phone.tls.set" : "phone.tls.unset")}</span>
        {!saved && <span className="mt-0.5 block text-xs font-normal text-stone">{t("phone.tls.only")} <a href={TLS_HOW} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">{t("phone.tls.how")}</a></span>}
      </summary>
      <form className="mt-2 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void run({ cert, key }); }}>
        <p className="text-sm text-stone">{t("phone.tls.what")}</p>
        <label className="flex flex-col gap-1 text-sm">{t("phone.tls.cert")}<input type="text" dir="ltr" required autoComplete="off" spellCheck={false} maxLength={1000} value={cert} onChange={(e) => setCert(e.target.value)} className={field} /></label>
        <label className="flex flex-col gap-1 text-sm">{t("phone.tls.key")}<input type="text" dir="ltr" required autoComplete="off" spellCheck={false} maxLength={1000} value={key} onChange={(e) => setKey(e.target.value)} className={field} /></label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={button} disabled={busy || cert.trim() === "" || key.trim() === ""}>{t("phone.tls.save")}</button>
          {saved && <button type="button" className={button} disabled={busy} onClick={() => void run(null)}>{t("phone.tls.clear")}</button>}
        </div>
      </form>
      {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`mt-2 text-sm ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
    </details>
  );
}
