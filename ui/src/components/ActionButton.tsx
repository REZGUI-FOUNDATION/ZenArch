// The one button under a reply (P6-136): the model suggested an action from the closed list; pressing it does the real thing
// through the pages and routes ZenArch already has. Restart and repair ask for one confirmation first. An id that is not in
// the list draws nothing.
import { useState } from "react";
import { actionOf } from "../lib/action-map.ts";
import { openConnect } from "../lib/connect-call.ts";
import { postHealth } from "../lib/health.ts";
import type { Health } from "../lib/health.ts";
import type { T } from "../lib/i18n.ts";
import { waitBack } from "../lib/restart.ts";
import { WaitingMark } from "./WaitingMark.tsx";

type Step = "idle" | "ask" | "working" | { said: string; bad: boolean };
const BTN = "inline-flex min-h-10 items-center rounded-full border border-strong px-3.5 text-sm transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100";

export function ActionButton({ t, id, onHealth }: { t: T; id: string; onHealth?: (h: Health) => void }) {
  const [step, setStep] = useState<Step>("idle");
  const a = actionOf(id);
  if (a === undefined) return null;
  const press = (): void => {
    if (a.to.kind === "page") location.hash = a.to.hash;
    else if (a.to.kind === "connect") openConnect();
    else setStep("ask");
  };
  const run = async (): Promise<void> => {
    if (a.to.kind !== "post") return;
    setStep("working");
    const r = await postHealth(a.to.path, { confirm: true });
    if (!r.ok) return setStep({ said: t("ch.act.failed", { why: r.why === "" ? t("connect.offline") : r.why }), bad: true });
    if (r.health !== undefined) onHealth?.(r.health);
    if (a.id === "restart" && !(await waitBack())) return setStep({ said: t("ch.h.slow"), bad: true });
    setStep({ said: t(a.to.done), bad: false });
  };
  return (
    <div className="mt-2 text-sm">
      {step === "idle" && <button type="button" onClick={press} className={BTN}>{t(a.label)}</button>}
      {step === "ask" && a.to.kind === "post" && (
        <div role="group" aria-label={t(a.label)} className="rounded-xl border border-strong p-2.5">
          <p>{t(a.to.ask)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" autoFocus onClick={() => void run()} className={`${BTN} border-ink bg-ink text-paper`}>{t("ch.act.yes")}</button>
            <button type="button" onClick={() => setStep("idle")} className={BTN}>{t("ch.act.no")}</button>
          </div>
        </div>
      )}
      {step === "working" && a.to.kind === "post" && <WaitingMark words size={20} label={t(a.to.working)} what={t("wait.read.slow")} late={t("wait.late")} />}
      {typeof step === "object" && <p role={step.bad ? "alert" : "status"} className={step.bad ? "text-torii" : ""}>{step.said}</p>}
    </div>
  );
}
