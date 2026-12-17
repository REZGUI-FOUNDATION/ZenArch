// Settings row (P3-068): how many delegated leads may work at once. Saved on the server, in the control
// document limits.json, and audited; work over the cap waits in the agent's queue.
import { useEffect, useState } from "react";
import { fetchSlots, saveCap } from "../lib/lead-cap.ts";
import type { LeadSlots } from "../lib/lead-cap.ts";
import type { T } from "../lib/i18n.ts";
import { whyWords } from "../lib/why.ts";

export function LeadCapSetting({ t }: { t: T }) {
  const [slots, setSlots] = useState<LeadSlots>();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();
  useEffect(() => {
    void fetchSlots().then((s) => { if (s !== undefined) { setSlots(s); setValue(String(s.cap)); } });
  }, []);
  if (slots === undefined) return null;
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= slots.max;
  const save = async (): Promise<void> => {
    setBusy(true);
    const r = await saveCap(n);
    setBusy(false);
    if (r.ok) { setSlots(r.slots); setValue(String(r.slots.cap)); }
    setNote(r.ok ? { bad: false, text: t("settings.leadCapSaved") } : { bad: true, text: t("settings.leadCapFailed", { why: r.why !== undefined ? whyWords(r.why, t) : t("settings.leadCapOffline") }) });
  };
  return (
    <div className="border-b border-hairline py-5">
      <label htmlFor="lead-cap" className="float-start w-48 pe-4 font-semibold">{t("settings.leadCap")}</label>
      <div className="flex flex-wrap items-center gap-3">
        <input id="lead-cap" type="number" min={1} max={slots.max} step={1} value={value} onChange={(e) => { setValue(e.target.value); setNote(undefined); }}
          className="w-20 rounded-md border border-strong bg-paper px-2 py-1.5 text-sm" />
        <button type="button" disabled={busy || !valid || n === slots.cap} onClick={() => void save()}
          className="min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:opacity-50">{t("settings.leadCapSave")}</button>
        <span className="text-sm text-stone">{t("settings.leadCapNow", { running: slots.running, free: slots.free })}</span>
        {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`text-sm ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
      </div>
      <p className="mt-2 text-xs text-stone">{t("settings.leadCapHint", { max: slots.max })}</p>
    </div>
  );
}
