// The emergency stop (P2-053), always in the top bar: a button, one confirm, then a "Stopped" state with
// Resume. The state is the server's, sent over the live stream the moment it changes, also by the command line or
// an agent (P6-123). "Stopped" shows only after the server said so; with no stream the button says "not known", and still works. A failed request says it failed and changes nothing.
// Stopped is told by shape (a square) and word, never by colour alone. Focus goes to the confirm, and back.
import { OctagonX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useControl } from "../hooks/useControl.ts";
import { controlShown } from "../lib/control.ts";
import { haltNow, resumeNow } from "../lib/halt.ts";
import type { HaltResult } from "../lib/halt.ts";
import type { T } from "../lib/i18n.ts";
import { Dialog } from "./Dialog.tsx";

const pill = "flex min-h-9 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors active:scale-[0.97]";

/** `compact`: the short word and a 44 px target, for the phone's top bar (P6-005). */
export function StopButton({ t, compact = false }: { t: T; compact?: boolean }) {
  const { control, onAnswer, firstLoad = false } = useControl();
  const halted = control?.halted === true;
  // While the page first connects the button stays (it always works) and says nothing about the state yet.
  const unknown = control !== undefined && controlShown(control, firstLoad, "halted") === "unknown";
  const onPc = control?.resumeOnPc === true; // a paired phone stops; resuming is done on the PC
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string>();
  const [resumeWhy, setResumeWhy] = useState<string>();
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (halted) setAsking(false); // stopped from elsewhere: the question is answered
  }, [halted]);
  useEffect(() => {
    if (!asking) return;
    const id = setTimeout(() => confirm.current?.focus(), 0); // after the dialog's own first focus
    return () => clearTimeout(id);
  }, [asking]);
  const run = async (call: () => Promise<HaltResult>, failed: (why: string) => void, done: (r: HaltResult & { ok: true }) => void) => {
    setBusy(true);
    const r = await call();
    setBusy(false);
    if (r.ok) done(r);
    else failed(r.why);
  };
  const stop = () => void run(haltNow, setWhy, (r) => { onAnswer({ halted: r.halted }); setAsking(false); setWhy(undefined); });
  const resume = () => void run(resumeNow, setResumeWhy, (r) => { onAnswer({ halted: r.halted, godmode: false }); setResumeWhy(undefined); });
  if (halted) {
    return (
      <div role="group" aria-label={t("halt.stopped")} className="flex flex-wrap items-center gap-2 rounded-full border-2 border-torii bg-raised py-0.5 ps-3 pe-0.5 max-sm:ms-auto">
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden className="shrink-0"><rect x="1.5" y="1.5" width="9" height="9" className="fill-torii" /></svg>
        <p role="status" className="text-sm font-semibold" title={t("halt.stoppedNote")}>{t("halt.stopped")}{onPc && <span className="block pe-2 text-xs font-normal text-stone">{t("halt.resumeOnPc")}</span>}</p>
        {!onPc && <button type="button" onClick={resume} disabled={busy} className={`${pill} border-strong bg-ink text-paper hover:opacity-90 disabled:opacity-50`}>{t("halt.resume")}</button>}
        {resumeWhy !== undefined && <p role="alert" className="w-full px-2 text-xs text-torii">{t("halt.resumeFailed", { why: resumeWhy })}</p>}
      </div>
    );
  }
  return (
    <>
      <button type="button" onClick={() => { setWhy(undefined); setAsking(true); }} title={unknown ? t("halt.unknownNote") : undefined}
        aria-label={compact ? `${t("halt.button")}${unknown ? `, ${t("halt.unknown")}` : ""}` : undefined} className={`${pill} border-torii bg-raised text-ink hover:bg-sunken ${compact ? "min-h-11 shrink-0 max-sm:gap-1.5 max-sm:px-2.5" : ""}`}>
        <OctagonX size={16} strokeWidth={1.75} aria-hidden /><span className={compact ? "grid text-start leading-4" : "flex items-baseline gap-2"}>
          {t(compact ? "halt.short" : "halt.button")}
          {unknown && <span className={`font-normal whitespace-nowrap text-stone ${compact ? "text-[11px] leading-3.5" : "text-xs"}`}>{t(compact ? "halt.unknownShort" : "halt.unknown")}</span>}
        </span>
      </button>
      {asking && (
        <Dialog title={t("halt.title")} closeLabel={t("halt.cancel")} onClose={() => setAsking(false)}>
          <p className="text-sm">{t("halt.body")}</p>
          {why !== undefined && <p role="alert" className="mt-2 text-sm text-torii">{t("halt.failed", { why })}</p>}
          <div className="mt-4 flex justify-end">
            <button ref={confirm} type="button" onClick={stop} disabled={busy} className="min-h-10 max-sm:min-h-12 max-sm:w-full rounded-md border-2 border-torii bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-50">{t("halt.confirm")}</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
