// The problem notice (P6-141): a calm card under the header, not a modal. For each open problem that the person has not seen:
// one plain sentence in the page language, what ZenArch does, one button, and the code small. "Got it" says it was seen;
// the notice leaves by itself when the fault is over (the server closes it). Repeats are a number, not more cards.
// Motion: the card eases in by opacity and a short rise (compositor only); it stays still with reduced motion.
import { X } from "lucide-react";
import { useState } from "react";
import { openConnect } from "../lib/connect-call.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { whyWords } from "../lib/why.ts";
import { doingOf, goOf, labelOf, markSeen, sentenceOf, toShow } from "../lib/problems.ts";
import type { Problem } from "../lib/problems.ts";

const BTN = "inline-flex min-h-10 items-center rounded-full border border-ink px-3.5 text-sm font-semibold transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100";

interface Props { problems: readonly Problem[]; t: T; lang: Lang; onList: (list?: Problem[]) => void }

export function ProblemNotice({ problems, t, lang, onList }: Props) {
  const { shown, more } = toShow(problems);
  const [failed, setFailed] = useState<string>();
  if (shown.length === 0) return null;
  const seen = async (p: Problem): Promise<void> => {
    const r = await markSeen(p);
    setFailed(r.ok ? undefined : whyWords(r.why, t));
    onList(r.ok ? r.open : undefined);
  };
  const press = (p: Problem): void => {
    const go = goOf(p.action);
    if (go.kind === "page") location.hash = go.hash;
    else if (go.kind === "connect") openConnect();
    else void seen(p);
  };
  return (
    <section aria-label={t("pn.label")} className="mx-auto max-w-[1600px] px-4 pt-3 sm:px-6">
      <ul className="grid gap-2">
        {shown.map((p) => {
          const go = goOf(p.action);
          return (
            <li key={`${p.code}:${p.part ?? ""}`} role={p.level === "broken" ? "alert" : "status"} className={`problem-card flex items-start gap-3 rounded-xl border border-hairline border-s-4 bg-raised px-4 py-3 ${p.level === "info" ? "border-s-stone" : "border-s-torii"}`}>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{sentenceOf(p, lang)}{p.count > 1 && <span className="text-stone"> · {t("pn.times", { n: p.count })}</span>}</p>
                <p className="mt-0.5 text-sm text-stone">{doingOf(p, lang)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="button" onClick={() => press(p)} className={BTN}>{t(`pn.act.${labelOf(p.action)}`)}</button>
                  <bdi dir="ltr" className="text-xs text-stone">{p.code}</bdi>
                </div>
              </div>
              {(go.kind === "page" || go.kind === "connect") && <button type="button" onClick={() => void seen(p)} aria-label={t("pn.seen.one", { code: p.code })} title={t("pn.seen")} className="-m-1 grid size-10 shrink-0 place-items-center rounded-full text-stone transition-transform duration-150 hover:text-ink active:scale-[0.97] motion-reduce:active:scale-100"><X aria-hidden size={18} /></button>}
            </li>
          );
        })}
      </ul>
      {more > 0 && <p className="mt-2 text-xs text-stone"><a href="#health" className="underline underline-offset-4">{t("pn.more", { n: more })}</a></p>}
      {failed !== undefined && <p role="alert" className="mt-2 text-xs text-torii">{failed}</p>}
    </section>
  );
}
