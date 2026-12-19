// The mode switch (P2-038), in the top bar next to the stop button: one switch with the chat's permission mode (board
// 18/12/2026). It says "on" only when the chat is in Bypass permissions and the server allows godmode (live stream, P6-123);
// "Turn on" and "Turn off" pick the chat's mode exactly as the menu under the box does. With no stream it says "not known". Turning godmode on asks one confirm
// that says what still asks and what is always refused; turning it off is one click. While everything is stopped
// the switch says so and cannot change. A failed request says it failed and the word stays as the server said.
// The word is told by shape and word, never by colour alone.
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useChatMode } from "../hooks/useChatMode.ts";
import { useControl } from "../hooks/useControl.ts";
import { chipPick, godmodeShown } from "../lib/claude-choice.ts";
import { controlShown } from "../lib/control.ts";
import type { T } from "../lib/i18n.ts";
import { Dialog } from "./Dialog.tsx";

const pill = "flex min-h-9 items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors active:scale-[0.97]";

export function ModeSwitch({ t }: { t: T }) {
  const { control, firstLoad = false } = useControl();
  const god = control?.godmode;
  const stopped = control?.halted === true;
  const [mode, setMode] = useChatMode();
  const shown = godmodeShown(mode, god, stopped);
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
    const r = await setMode(chipPick(on));
    setBusy(false);
    if (r === undefined || r.ok) { setAsking(false); setWhy(undefined); }
    else setWhy(r.why);
  };
  if (control?.resumeOnPc === true) return null; // a phone: the mode is the PC's
  // The first connection is still opening: a neutral placeholder of the same size, not "not known" (audit section 3).
  // Only opacity moves, and not at all with reduced motion.
  if (!stopped && controlShown(control, firstLoad, "godmode") === "loading") {
    return (
      <div role="status" aria-busy="true" className={`${pill} border-hairline bg-raised`} title={t("gm.hint")}>
        <ShieldCheck size={16} strokeWidth={1.75} aria-hidden className="text-stone" />
        <span className="text-stone">{t("gm.label")}:</span>
        <span aria-hidden className="h-3 w-12 animate-pulse rounded-full bg-sunken motion-reduce:animate-none" />
        <span className="sr-only">{t("link.word.connecting")}</span>
      </div>
    );
  }
  if (control === undefined) return null; // the first moment after a loss: the stream or a read answers in half a second
  const label = (
    <span className="flex items-center gap-2" role="status">
      {shown === "on" ? <ShieldAlert size={16} strokeWidth={1.75} aria-hidden /> : <ShieldCheck size={16} strokeWidth={1.75} aria-hidden />}
      <span className="text-stone">{t("gm.label")}:</span>
      <span className={`font-semibold ${shown === "on" ? "text-torii" : ""}`}>{t(shown === "stopped" ? "gm.stopped" : shown === "unknown" ? "gm.unknown" : shown === "on" ? "gm.god" : "gm.normal")}</span>
    </span>
  );
  if (stopped) return <div className={`${pill} border-hairline bg-raised`} title={`${t("gm.hint")} ${t("gm.stoppedNote")}`}>{label}</div>;
  if (fixed) return <div className={`${pill} border-hairline bg-raised`} title={t("gm.hint")}>{label}</div>;
  return (
    <div className={`${pill} border-hairline bg-raised py-0.5 pe-0.5`} title={t("gm.hint")}>
      {label}
      {shown === "on" ? (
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
