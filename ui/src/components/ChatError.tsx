// An error of the local chat in plain words (P6-136): one sentence for its code and one button that fixes it. The code and the
// raw text of the error stay behind "Details" (P6-163). The buttons go through the pages that already exist. A used-up Claude
// plan says when it comes back, when Claude's words give the time, and its button waits until then.
import { useEffect, useState } from "react";
import { openConnect } from "../lib/connect-call.ts";
import { MODEL_MENU } from "./ModelPicker.tsx";
import { problemCodeOf, wordsOf } from "../lib/error-words.ts";
import { clock } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { resetAt } from "../lib/limit-reset.ts";

const BTN = "mt-1.5 inline-flex min-h-10 items-center rounded-full border border-ink px-3.5 text-sm font-semibold transition-transform duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:border-strong disabled:font-normal disabled:text-stone disabled:active:scale-100 motion-reduce:active:scale-100";

/** `onRetry` undefined: the one button lives elsewhere (Retry in a bubble that was not sent, Continue under a cut reply). */
export function ChatError({ t, lang, code, raw, onRetry }: { t: T; lang: Lang; code: string | undefined; raw: string; onRetry?: (() => void) | undefined }) {
  const w = wordsOf(code);
  const zen = problemCodeOf(code);
  const [at] = useState(() => (code === "claude-limit" ? resetAt(raw, new Date()) : undefined));
  const [due, setDue] = useState(() => at === undefined || at.getTime() <= Date.now());
  useEffect(() => {
    if (at === undefined || due) return;
    const id = window.setTimeout(() => setDue(true), Math.min(at.getTime() - Date.now() + 500, 2 ** 31 - 1));
    return () => window.clearTimeout(id);
  }, [at, due]);
  const time = at === undefined ? undefined : clock(at.toISOString(), lang);
  const press = (): void => {
    if (w.fix === "retry") onRetry?.();
    else if (w.fix === "choose") window.dispatchEvent(new Event(MODEL_MENU));
    else openConnect(); // the key, and a new search: the connect screen looks again by itself
  };
  // A used-up plan: "Try again at HH:MM" until then, then "Try again". Without a time in Claude's words: "Try again" now.
  const limit = code === "claude-limit" && onRetry !== undefined;
  return (
    <div role="alert" className="mt-1 rounded-xl border border-torii px-3 py-2 text-xs">
      <p className="text-sm">{time !== undefined ? t("cs.err.claude-limit.at", { time }) : t(w.sentence)}</p>
      {limit ? (
        <button type="button" onClick={onRetry} disabled={!due} className={BTN}>{due ? t("cs.fix.retry") : t("cs.fix.retryAt", { time: time ?? "" })}</button>
      ) : w.button !== undefined && w.fix !== "none" && (w.fix !== "retry" || onRetry !== undefined) && <button type="button" onClick={press} className={BTN}>{t(w.button)}</button>}
      <details className="text-stone">
        <summary className="flex min-h-9 cursor-pointer items-center underline underline-offset-4">{t("cs.details")}</summary>
        {zen !== undefined && <bdi dir="ltr" className="block">{zen}</bdi>}
        <bdi dir="ltr" className="block break-words">{raw}</bdi>
      </details>
    </div>
  );
}
