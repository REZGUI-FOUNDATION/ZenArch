// An error of the local chat in plain words (P6-136): one sentence for its code and one button that fixes it. The raw text of the
// error stays behind "Details". The buttons go through the pages that already exist.
import { openConnect } from "../lib/connect-call.ts";
import { MODEL_MENU } from "./ModelPicker.tsx";
import { problemCodeOf, wordsOf } from "../lib/error-words.ts";
import type { T } from "../lib/i18n.ts";

/** `onRetry` undefined: the one button lives elsewhere (Retry in a bubble that was not sent, Continue under a cut reply). */
export function ChatError({ t, code, raw, onRetry }: { t: T; code: string | undefined; raw: string; onRetry?: (() => void) | undefined }) {
  const w = wordsOf(code);
  const zen = problemCodeOf(code);
  const press = (): void => {
    if (w.fix === "retry") onRetry?.();
    else if (w.fix === "choose") window.dispatchEvent(new Event(MODEL_MENU));
    else openConnect(); // the key, and a new search: the connect screen looks again by itself
  };
  return (
    <div role="alert" className="mt-1 rounded-xl border border-torii px-3 py-2 text-xs">
      <p className="text-sm">{t(w.sentence)}</p>
      {w.button !== undefined && w.fix !== "none" && (w.fix !== "retry" || onRetry !== undefined) && <button type="button" onClick={press} className="mt-1.5 inline-flex min-h-10 items-center rounded-full border border-ink px-3.5 text-sm font-semibold transition-transform duration-150 active:scale-[0.97]">{t(w.button)}</button>}
      {zen !== undefined && <bdi dir="ltr" className="mt-1 block text-xs text-stone">{zen}</bdi>}
      <details className="text-stone"><summary className="flex min-h-9 cursor-pointer items-center underline underline-offset-4">{t("cs.details")}</summary><bdi dir="ltr" className="break-words">{raw}</bdi></details>
    </div>
  );
}
