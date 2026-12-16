// The last repairs (P6-109): one line per fault, newest first; its tries, their steps, and the state before and after
// open below it.
import { ChevronRight } from "lucide-react";
import { clock } from "../lib/format.ts";
import { casesOf } from "../lib/health.ts";
import type { Health, Incident } from "../lib/health.ts";
import { causeText, evidenceText, faultText, partName, resultOf, stateText, stepText, whyText, willText } from "../lib/health-words.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { Facts, Section } from "./HealthParts.tsx";
import { Status } from "./Status.tsx";

export function HealthRepairs({ h, t, lang }: { h: Health; t: T; lang: Lang }) {
  const cases = casesOf(h.incidents);
  return (
    <Section id="repairs" title={t("health.incidents.title")} hint={t(cases.length === 0 ? "health.incidents.none" : "health.incidents.hint")}>
      {cases.length > 0 && (
        <ul className="mt-3 divide-y divide-hairline border-y border-hairline text-sm">
          {cases.map(({ incident, newest, tries }) => {
            const r = resultOf(newest, t);
            return (
              <li key={incident}>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-2.5 [&::-webkit-details-marker]:hidden">
                    <ChevronRight size={14} aria-hidden className="shrink-0 text-stone group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:rotate-90" />
                    <span className="font-semibold"><bdi>{partName(newest.part, t)}</bdi></span>
                    <Status kind={r.kind} word={r.word} />
                    <span className="ms-auto text-stone tabular-nums">{clock(newest.ts, lang)}</span>
                  </summary>
                  <div className="max-w-prose space-y-4 ps-6.5 pb-4">
                    <p>{faultText(newest.symptom, t)} {t("health.waits.cause", { cause: causeText(newest.cause, t) })}</p>
                    {tries.map((i) => <Try key={`${i.try}:${i.remedy ?? ""}`} i={i} h={h} t={t} lang={lang} />)}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function Try({ i, h, t, lang }: { i: Incident; h: Health; t: T; lang: Lang }) {
  const r = resultOf(i, t);
  const why = whyText(i, t);
  const seen = evidenceText(i.part, i.evidence, t);
  const ran = i.steps.length > 0; // asked, told or not allowed: nothing ran, so there is no before and after
  return (
    <div>
      <p className="flex flex-wrap items-center gap-x-2">
        {ran && <span className="font-semibold">{t("health.incidents.try", { n: i.try })}</span>}
        <Status kind={r.kind} word={r.word} />
        {i.allowed !== "no" && <span className="text-stone">{t(`health.incidents.by.${i.allowed}`)}</span>}
        <span className="text-stone tabular-nums">{clock(i.ts, lang)}</span>
      </p>
      {why !== undefined && <p className="mt-1">{why}</p>}
      {i.remedy !== null && i.level !== null && i.level < 4 && <p className="mt-1">{willText(i.remedy, h, t)} <span className="text-stone">{t(`health.level.${i.level}`)}</span></p>}
      {ran && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-stone">{t("health.incidents.before")}</dt>
          <dd>{stateText(i.state, t)}{seen.length > 0 && <>. <Facts of={seen} /></>}</dd>
          <dt className="text-stone">{t("health.incidents.steps")}</dt>
          <dd><ol>{i.steps.map((s, n) => <li key={n}>{stepText(s.step, t)}{!s.ok && `: ${t("health.incidents.stepFailed")}`} <bdi className="text-stone tabular-nums">({s.ms} ms)</bdi></li>)}</ol></dd>
          <dt className="text-stone">{t("health.incidents.after")}</dt>
          <dd>{i.after === null ? t("health.incidents.notChecked") : `${stateText(i.after.state, t)}${i.after.symptom === null ? "" : `. ${faultText(i.after.symptom, t)}`}`}</dd>
        </dl>
      )}
    </div>
  );
}
