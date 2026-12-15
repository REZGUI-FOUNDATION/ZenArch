// Settings row (P2-092): quiet hours. Saved on the server in control/quiet-hours.json and audited.
// In the hours only the chosen level and above alert; the rest waits for one digest when they end.
import { useEffect, useState } from "react";
import { saveQuiet } from "../lib/quiet.ts";
import type { PassLevel, Quiet } from "../lib/quiet.ts";
import type { T } from "../lib/i18n.ts";

const LEVELS: PassLevel[] = ["critical", "decision", "important"];
const field = "rounded-md border border-strong bg-paper px-2 py-1.5 text-sm";

export function QuietSetting({ t, quiet, onSaved }: { t: T; quiet: Quiet; onSaved: (q: Quiet) => void }) {
  const [draft, setDraft] = useState<Quiet>(quiet);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();
  useEffect(() => setDraft(quiet), [quiet]);
  const edit = (p: Partial<Quiet>) => { setDraft({ ...draft, ...p }); setNote(undefined); };
  const same = JSON.stringify(draft) === JSON.stringify(quiet);
  const save = async (): Promise<void> => {
    setBusy(true);
    const r = await saveQuiet(draft);
    setBusy(false);
    if (r.ok) onSaved(r.quiet);
    setNote(r.ok ? { bad: false, text: t("settings.leadCapSaved") } : { bad: true, text: t("settings.leadCapFailed", { why: r.why ?? t("settings.leadCapOffline") }) });
  };
  return (
    <fieldset className="border-b border-hairline py-5">
      <legend className="float-start w-48 pe-4 font-semibold">{t("quiet.title")}</legend>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-ink" checked={draft.on} onChange={(e) => edit({ on: e.target.checked })} />
        {t("quiet.on")}
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">{t("quiet.from")}
          <input type="time" required value={draft.from} disabled={!draft.on} onChange={(e) => edit({ from: e.target.value })} className={field} /></label>
        <label className="flex items-center gap-2">{t("quiet.to")}
          <input type="time" required value={draft.to} disabled={!draft.on} onChange={(e) => edit({ to: e.target.value })} className={field} /></label>
        <label className="flex items-center gap-2">{t("quiet.passes")}
          <select value={draft.passes} disabled={!draft.on} onChange={(e) => edit({ passes: e.target.value as PassLevel })} className={field}>
            {LEVELS.map((l) => <option key={l} value={l}>{t(`quiet.level.${l}`)}</option>)}
          </select></label>
        <button type="button" disabled={busy || same || draft.from === draft.to} onClick={() => void save()}
          className="min-h-10 rounded-md border border-strong px-3 py-1.5 hover:border-ink disabled:opacity-50">{t("quiet.save")}</button>
        {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`text-sm ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
      </div>
      <p className="mt-2 text-xs text-stone">{t("quiet.hint")}</p>
    </fieldset>
  );
}
