// The steps of the connection as they really happen, and a failure in plain words with one button that fixes it (P6-134).
// No timing is made up: a row moves when the server says so. "Other ways" stay folded.
import { useEffect, useRef } from "react";
import { wordsOf } from "../lib/error-words.ts";
import { STEPS, wantsKey } from "../lib/connect-steps.ts";
import type { Run, StepId, StepState } from "../lib/connect-steps.ts";
import type { Key, T } from "../lib/i18n.ts";
import { ConnectKey } from "./ConnectKey.tsx";

const MARK: Record<StepState, string> = {
  wait: "shadow-[inset_0_0_0_2px_var(--hairline)]",
  now: "border-2 border-hairline border-t-torii animate-spin [animation-duration:0.7s] motion-reduce:[animation-duration:2.4s]",
  done: "bg-moss",
  failed: "bg-torii",
};

function Row({ state, text }: { state: StepState; text: string }) {
  return (
    <li className={`flex items-center gap-3 py-1.5 transition-colors duration-200 ${state === "done" ? "text-ink" : state === "failed" ? "text-torii" : "text-stone"}`}>
      <i aria-hidden className={`grid size-[18px] flex-none place-items-center rounded-full ${MARK[state]}`}>
        {state === "done" && <span className="h-1 w-2 -translate-y-px -rotate-45 border-b-2 border-s-2 border-paper" />}
        {state === "failed" && <span className="text-[11px] leading-none font-bold text-paper">!</span>}
      </i>{text}
    </li>
  );
}

interface Props {
  t: T; run: Run; name: string; page: string;
  onKey: (key: string) => void; kind?: string | undefined; onApp?: (() => void) | undefined; onSearch: () => void; onChoose: () => void; onRetry: () => void; onSkip: () => void;
}

export function ConnectRun({ t, run, name, page, kind, onApp, onKey, onSearch, onChoose, onRetry, onSkip }: Props) {
  const words = wordsOf(run.fail?.code);
  const key = wantsKey(run);
  const box = useRef<HTMLDivElement>(null);
  // Focus goes to the one thing to do: the key field (which takes it itself) or the button that fixes it.
  useEffect(() => { if (run.fail !== undefined && !key) box.current?.querySelector("button")?.focus({ preventScroll: true }); }, [run.fail, key]);
  const text = (id: StepId): string => id === "reach" ? t("cs.step.reach", { name })
    : id === "model" ? (run.model !== undefined && run.automatic !== true ? t("cs.step.model.named", { model: run.model }) : t("cs.step.model.auto"))
    : t(`cs.step.${id}` as Key);
  const fix = (): void => (words.fix === "search" ? onSearch() : words.fix === "choose" ? onChoose() : onRetry());
  return (
    <div>
      <ol aria-label={t("cs.run.label")} className="mx-auto mt-5 w-max max-w-full list-none p-0">
        {STEPS.map((id) => <Row key={id} state={run.steps[id]} text={text(id)} />)}
      </ol>
      {run.fail !== undefined && (
        <div ref={box} className="mx-auto mt-4 max-w-md rounded-xl border border-hairline bg-raised p-3.5">
          <p role="alert" className="font-semibold">{t(words.sentence)}</p>
          {key ? <div className="mt-2"><ConnectKey t={t} name={name} page={page} kind={kind} again={run.fail.code === "key-refused"} onKey={onKey} {...(onApp === undefined ? {} : { onApp })} /></div>
            : words.button !== undefined && <button type="button" onClick={fix} className="mt-3 min-h-11 w-full rounded-xl bg-ink px-4 text-base font-semibold text-paper transition-transform duration-150 active:scale-[0.97]">{t(words.button)}</button>}
          <details className="mt-3 text-sm text-stone">
            <summary className="flex min-h-10 cursor-pointer items-center underline underline-offset-4">{t("cs.other")}</summary>
            <div className="flex flex-wrap gap-2 pb-1">
              <button type="button" onClick={onSearch} className="min-h-10 rounded-full border border-strong px-3.5 text-ink">{t("cs.again")}</button>
              <button type="button" onClick={onChoose} className="min-h-10 rounded-full border border-strong px-3.5 text-ink">{t("cs.fix.choose")}</button>
              <button type="button" onClick={onSkip} className="min-h-10 rounded-full border border-strong px-3.5 text-ink">{t("cs.skip")}</button>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
