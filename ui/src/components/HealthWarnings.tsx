// The early warning (P6-110): the same fault for the third time, also when each repair worked. It is a notice, not an
// alarm: it stays on this page, starts nothing, and Seen puts it away.
import type { Act } from "../hooks/useHealthAct.ts";
import { clock } from "../lib/format.ts";
import { WARNING } from "../lib/health.ts";
import type { Health, Warning } from "../lib/health.ts";
import { causeText, faultText, partName } from "../lib/health-words.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { Failed, quiet, Section } from "./HealthParts.tsx";

const idOf = (w: Warning) => `warning:${w.part}:${w.symptom}:${w.cause}`;

export function HealthWarnings({ h, act, onDone, t, lang }: { h: Health; act: Act; onDone: (said: string) => void; t: T; lang: Lang }) {
  if (h.warnings.length === 0) return null;
  const seen = async (w: Warning) => {
    const r = await act.run(idOf(w), WARNING, { part: w.part, symptom: w.symptom, cause: w.cause });
    if (r.ok) onDone(t("unknown.did.seen", { part: partName(w.part, t) }));
  };
  return (
    <Section id="warnings" title={t("warning.title")} hint={t("warning.hint")}>
      <ul className="mt-3 divide-y divide-hairline border-y border-hairline text-sm">
        {h.warnings.map((w) => (
          <li key={idOf(w)} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-72 [&>p]:max-w-prose">
              <p className="font-semibold"><bdi>{partName(w.part, t)}</bdi></p>
              <p className="mt-1">{faultText(w.symptom, t)} {t("health.waits.cause", { cause: causeText(w.cause, t) })}</p>
              <p className="mt-1 text-stone tabular-nums">{t("warning.times", { n: w.times, first: clock(w.first, lang), last: clock(w.last, lang) })} {w.now && t("warning.now")}</p>
              <Failed act={act} at={idOf(w)} t={t} />
            </div>
            <button type="button" disabled={act.busy !== undefined} onClick={() => void seen(w)} aria-label={t("unknown.did.seen", { part: partName(w.part, t) })} className={quiet}>{t("warning.seen")}</button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-stone">{t("warning.again")}</p>
    </Section>
  );
}
