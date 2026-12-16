// The answer to a human step (P3-053, design P3-006): Done with an optional note, or Can't do with a reason.
// The answer goes to the server, which records it as the human's and audits it; the task then goes on.
import { useState } from "react";
import type { HumanStep } from "../lib/api.ts";
import type { T } from "../lib/i18n.ts";
import { answerStep } from "../lib/tasks.ts";

export function StepAnswer({ step, t }: { step: HumanStep; t: T }) {
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "failed" | "needReason">("idle");
  const send = async (answer: "done" | "declined"): Promise<void> => {
    if (answer === "declined" && note.trim() === "") return setState("needReason");
    setState("busy");
    setState((await answerStep(step.task, step.step, answer, note)) ? "idle" : "failed");
  };
  return (
    <div className="mt-3 flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-xs text-stone">
        {t("step.note")}
        <textarea value={note} maxLength={2000} rows={2} onChange={(e) => setNote(e.target.value)} className="rounded border border-strong bg-paper px-2 py-1 text-sm text-ink" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={state === "busy"} onClick={() => void send("done")} className="rounded-md bg-ink px-3 py-1 text-sm max-sm:min-h-14 max-sm:flex-1 max-sm:text-base text-paper disabled:opacity-50">{t("step.done")}</button>
        <button type="button" disabled={state === "busy"} onClick={() => void send("declined")} className="rounded-md border border-strong px-3 py-1 text-sm max-sm:min-h-14 max-sm:flex-1 max-sm:text-base disabled:opacity-50">{t("step.cantDo")}</button>
      </div>
      {state === "needReason" && <p role="alert" className="text-xs text-torii">{t("step.needReason")}</p>}
      {state === "failed" && <p role="alert" className="text-xs text-torii">{t("step.failed")}</p>}
    </div>
  );
}
