// The mode switch (P2-038), in the top bar next to the stop button: a clear word for the current mode, from the
// server over the live stream (P6-123); with no stream it says "not known" and offers no change. Turning godmode on asks one confirm
// that says what still asks and what is always refused; turning it off is one click. While everything is stopped
// the switch says so and cannot change. A failed request says it failed and the word stays as the server said.
// The word is told by shape and word, never by colour alone.
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useControl } from "../hooks/useControl.ts";
import { setGodmode } from "../lib/godmode.ts";
import type { T } from "../lib/i18n.ts";
import { Dialog } from "./Dialog.tsx";

const pill = "flex min-h-9 items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors active:scale-[0.97]";

export function ModeSwitch({ t }: { t: T }) {
  const { control, onAnswer } = useControl();
  const god = control?.godmode;
  const stopped = control?.halted === true;
  const fixed = stopped || god === undefined;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string>();
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (fixed) setAsking(false); // or the question would come back by itself later
  }, [fixed]);
  useEffect(() => {
    if (!asking) return;
    const id = setTimeout(() => confirm.current?.focus(), 0); // after the dialog's own first focus
    return () => clearTimeout(id);
  }, [asking]);
  const change = async (on: boolean) => {
    setBusy(true);
    const r = await setGodmode(on);
    setBusy(false);
    if (r.ok) { onAnswer({ godmode: r.godmode }); setAsking(false); setWhy(undefined); }
    else setWhy(r.why);
  };
  if (control === undefined || control.resumeOnPc === true) return null; // the first moment, or a phone: the mode is the PC's
  const label = (
    <span className="flex items-center gap-2" role="status">
      {god && !stopped ? <ShieldAlert size={16} strokeWidth={1.75} aria-hidden /> : <ShieldCheck size={16} strokeWidth={1.75} aria-hidden />}
      <span className="text-stone">{t("gm.label")}:</span>
      <span className="font-semibold">{stopped ? t("gm.stopped") : god === undefined ? t("gm.unknown") : god ? t("gm.god") : t("gm.normal")}</span>
    </span>
  );
  if (stopped) return <div className={`${pill} border-hairline bg-raised`} title={`${t("gm.hint")} ${t("gm.stoppedNote")}`}>{label}</div>;
  if (fixed) return <div className={`${pill} border-hairline bg-raised`} title={t("gm.hint")}>{label}</div>;
  return (
    <div className={`${pill} border-hairline bg-raised py-0.5 pe-0.5`} title={t("gm.hint")}>
      {label}
      {god ? (
        <button type="button" disabled={busy} onClick={() => void change(false)} className="min-h-8 rounded-full border border-strong px-3 text-sm hover:border-ink disabled:opacity-50">{t("gm.turnOff")}</button>
      ) : (
        <button type="button" onClick={() => { setWhy(undefined); setAsking(true); }} className="min-h-8 rounded-full border border-strong px-3 text-sm hover:border-ink">{t("gm.turnOn")}</button>
      )}
      {why !== undefined && !asking && <p role="alert" className="w-full text-xs text-torii">{t("gm.failed", { why })}</p>}
      {asking && (
        <Dialog title={t("gm.title")} closeLabel={t("gm.cancel")} onClose={() => setAsking(false)}>
          <p className="text-sm">{t("gm.intro")}</p>
          <p className="mt-2 text-sm">{t("gm.asks")}</p>
          <p className="mt-2 text-sm">{t("gm.refused")}</p>
          {why !== undefined && <p role="alert" className="mt-2 text-sm text-torii">{t("gm.failed", { why })}</p>}
          <div className="mt-4 flex justify-end">
            <button ref={confirm} type="button" disabled={busy} onClick={() => void change(true)} className="min-h-10 rounded-md border-2 border-torii bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-50">{t("gm.confirm")}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
