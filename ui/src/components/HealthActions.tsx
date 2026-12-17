// Restart and "Repair what you can" on the Health page (P6-133, P6-136). Each asks for one confirmation, then shows the moving
// mark while it runs. After a restart the page waits for ZenArch and says when it is back; the live stream reconnects by itself.
import { useRef, useState } from "react";
import { postHealth } from "../lib/health.ts";
import type { Health } from "../lib/health.ts";
import type { Key, T } from "../lib/i18n.ts";
import { waitBack } from "../lib/restart.ts";
import { WaitingMark } from "./WaitingMark.tsx";

type Which = "restart" | "repair";
type Step = { at: "idle" } | { at: "ask"; which: Which } | { at: "run"; which: Which } | { at: "said"; text: string; bad: boolean };
const BTN = "min-h-10 rounded-lg border border-strong px-4 text-sm transition-transform duration-150 hover:border-ink active:scale-[0.97] motion-reduce:active:scale-100";
const PATH: Record<Which, string> = { restart: "/api/restart", repair: "/api/policy/repair/run" };
const NAME: Record<Which, Key> = { restart: "ch.h.restart", repair: "ch.h.repair" };
const ASK: Record<Which, Key> = { restart: "ch.act.ask.restart", repair: "ch.act.ask.repair" };
const WORKING: Record<Which, Key> = { restart: "ch.h.restarting", repair: "ch.h.repairing" };

export function HealthActions({ t, onHealth }: { t: T; onHealth: (h: Health) => void }) {
  const [step, setStep] = useState<Step>({ at: "idle" });
  const said = useRef<HTMLParagraphElement>(null);
  const run = async (which: Which): Promise<void> => {
    setStep({ at: "run", which });
    const r = await postHealth(PATH[which], { confirm: true });
    if (!r.ok) return setStep({ at: "said", text: t("ch.act.failed", { why: r.why === "" ? t("connect.offline") : r.why }), bad: true });
    if (r.health !== undefined) onHealth(r.health);
    if (which === "restart" && !(await waitBack())) return setStep({ at: "said", text: t("ch.h.slow"), bad: true });
    setStep({ at: "said", text: t(which === "restart" ? "ch.act.back" : "ch.h.repaired"), bad: false });
    window.setTimeout(() => said.current?.focus(), 0);
  };
  return (
    <section aria-labelledby="health-actions" className="mt-4">
      <h2 id="health-actions" className="sr-only">{t("ch.h.title")}</h2>
      {(step.at === "idle" || step.at === "said") && (
        <div className="flex flex-wrap gap-2">
          {(["repair", "restart"] as const).map((w) => <button key={w} type="button" onClick={() => setStep({ at: "ask", which: w })} className={BTN}>{t(NAME[w])}</button>)}
        </div>
      )}
      {step.at === "ask" && (
        <div role="group" aria-label={t(NAME[step.which])} className="max-w-md rounded-lg border border-strong bg-raised p-3 text-sm">
          <p>{t(ASK[step.which])}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" autoFocus onClick={() => void run(step.which)} className={`${BTN} border-ink bg-ink text-paper`}>{t("ch.act.yes")}</button>
            <button type="button" onClick={() => setStep({ at: "idle" })} className={BTN}>{t("ch.act.no")}</button>
          </div>
        </div>
      )}
      {step.at === "run" && <WaitingMark words size={28} label={t(WORKING[step.which])} what={t("wait.read.slow")} late={t("wait.late")} className="min-h-10" />}
      {step.at === "said" && <p ref={said} tabIndex={-1} role={step.bad ? "alert" : "status"} className={`mt-2 text-sm outline-none ${step.bad ? "text-torii" : ""}`}>{step.text}</p>}
    </section>
  );
}
