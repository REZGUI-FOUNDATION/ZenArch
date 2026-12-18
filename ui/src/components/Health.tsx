// The Health page (P6-109, design docs/design/P6-090-self-repair.md, part 4): what waits for the human, each part of
// ZenArch, the last repairs, what it learned, the repairs of the community and the one setting. Quiet when all is well.
// On the PC only: the phone listener has none of these routes. Everything shown comes from the server's checks.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useHealthAct } from "../hooks/useHealthAct.ts";
import { clock } from "../lib/format.ts";
import { ANSWER, inOrder, readHealth, RETRY } from "../lib/health.ts";
import type { Health as View, Part, UnknownView, Waiting } from "../lib/health.ts";
import { causeText, evidenceText, faultText, kindOfState, originText, partName, resultWord, stateText, tipText, willText } from "../lib/health-words.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { hasNews, offerOf, wantShare } from "../lib/share.ts";
import { HealthActions } from "./HealthActions.tsx";
import { HealthLessons } from "./HealthLessons.tsx";
import { HealthNumbers } from "./HealthNumbers.tsx";
import { HealthOutside } from "./HealthOutside.tsx";
import { Facts, Failed, main, quiet, Section } from "./HealthParts.tsx";
import { HealthRepairs } from "./HealthRepairs.tsx";
import { HealthShared } from "./HealthShared.tsx";
import { HealthAsked, HealthUnknown } from "./HealthUnknown.tsx";
import { HealthWarnings } from "./HealthWarnings.tsx";
import { RetryButton } from "./LinkState.tsx";
import { Shape } from "./Status.tsx";

export function Health({ h, onHealth, t, lang }: { h: View | undefined; onHealth: (h: Partial<View>) => void; t: T; lang: Lang }) {
  const act = useHealthAct(onHealth);
  const [said, setSaid] = useState("");
  // The live stream sends the health when a check changes. Who may lead changes elsewhere, so the page reads it once when it opens.
  const take = useRef(onHealth);
  take.current = onHealth;
  useEffect(() => {
    let alive = true;
    void readHealth().then((v) => { if (alive && v !== undefined) take.current(v); });
    return () => { alive = false; };
  }, []);
  const title = useRef<HTMLHeadingElement>(null);
  const answer = async (w: Waiting, yes: boolean) => {
    const r = await act.run(`answer:${w.part}`, ANSWER, { part: w.part, remedy: w.remedy, yes });
    if (!r.ok) return;
    const part = partName(w.part, t);
    setSaid(!yes ? t("health.did.no", { part }) : r.result === "repaired" ? t("health.did.repaired", { part }) : t("health.did.other", { part, result: resultWord(r.result ?? "refused", t) }));
    title.current?.focus(); // the card that held the focus is gone; the result is written under the title
  };
  const retry = async (part: string) => {
    if ((await act.run(`retry:${part}`, RETRY, { part })).ok) setSaid(t("health.did.retried", { part: partName(part, t) }));
  };
  /** Said under the title, which also takes the focus of the button that is gone. */
  const done = (what: string, unknown?: UnknownView) => {
    if (unknown !== undefined) onHealth({ unknown });
    if (what === "") return;
    setSaid(what);
    title.current?.focus();
  };
  return (
    <section aria-labelledby="health-title" className="max-w-4xl py-6">
      <h1 id="health-title" ref={title} tabIndex={-1} className="w-fit text-2xl font-semibold">{t("tab.health")}</h1>
      <p className="mt-1 max-w-prose text-sm text-stone">{t("health.intro")}</p>
      <HealthActions t={t} onHealth={onHealth} />
      {h === undefined ? <p className="mt-4 text-sm text-stone">{t("health.none")}</p> : (
        <>
          <p className="mt-4 flex items-center gap-2 font-semibold"><Shape kind={h.state === "ok" ? "working" : h.state === "unknown" ? "idle" : "stuck"} />{t(`health.all.${h.state}`)}</p>
          <p role="status" className="min-h-6 pt-1 text-sm">{said}</p>
          {h.waiting.length > 0 && (
            <section aria-labelledby="health-waits" className="mt-4">
              <h2 id="health-waits" className="text-lg font-semibold">{t("health.waits.title")}</h2>
              <ul className="mt-3 space-y-3">
                {h.waiting.map((w) => (
                  <Waits key={`${w.part}:${w.remedy}`} w={w} h={h} busy={act.busy !== undefined} working={act.busy === `answer:${w.part}`} onAnswer={(yes) => void answer(w, yes)} t={t} lang={lang}>
                    <Failed act={act} at={`answer:${w.part}`} t={t} />
                  </Waits>
                ))}
              </ul>
            </section>
          )}
          <HealthUnknown h={h} act={act} onDone={done} t={t} lang={lang} />
          <HealthWarnings h={h} act={act} onDone={done} t={t} lang={lang} />
          <Section id="parts" title={t("health.parts.title")}>
            <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
              {inOrder(h.parts).map((p) => (
                <PartRow key={p.part} p={p} asked={act.busy === `retry:${p.part}`} onRetry={() => void retry(p.part)} t={t} lang={lang}>
                  <Failed act={act} at={`retry:${p.part}`} t={t} />
                </PartRow>
              ))}
            </ul>
          </Section>
          <HealthRepairs h={h} t={t} lang={lang} />
          <HealthAsked h={h} act={act} onDone={done} t={t} lang={lang} />
          <HealthLessons h={h} act={act} onSaid={setSaid} t={t} lang={lang} />
          <HealthShared h={h} act={act} t={t} />
          <HealthOutside h={h} act={act} t={t} />
          <HealthNumbers t={t} />
          {hasNews(h.share) && <p className="mt-6 text-sm"><a href="#settings" onClick={wantShare} className="underline underline-offset-2 hover:text-torii">{t(offerOf(h.share!) === undefined ? "share.hint.sent" : "share.hint")}</a></p>}
        </>
      )}
    </section>
  );
}

function PartRow({ p, asked, onRetry, t, lang, children }: { p: Part; asked: boolean; onRetry: () => void; t: T; lang: Lang; children: ReactNode }) {
  const name = partName(p.part, t);
  const tip = tipText(p, t);
  const waits = p.repair === "waiting"; // its card above says the rest
  const seen = waits ? [] : evidenceText(p.part, p.evidence, t);
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-72">
        <p className="flex flex-wrap items-center gap-x-2">
          <span className="grid size-3.5 place-items-center"><Shape kind={kindOfState(p)} /></span>
          <span className="font-semibold"><bdi>{name}</bdi></span>
          <span className="text-sm text-stone">{stateText(p.state, t)} {t("health.since", { time: clock(p.since, lang) })}</span>
        </p>
        <div className="ps-5.5 text-sm">
          {p.symptom !== undefined && !waits && <p className="mt-1 max-w-prose">{faultText(p.symptom, t)}</p>}
          {tip !== undefined && <p className="mt-1 max-w-prose">{tip}</p>}
          {p.repair === "set-aside" && <p className="mt-1 max-w-prose">{t("health.parts.aside")}</p>}
          {seen.length > 0 && <p className="mt-1 text-stone tabular-nums"><Facts of={seen} /></p>}
          {children}
        </div>
      </div>
      {p.state !== "ok" && !waits && <RetryButton asked={asked} onRetry={onRetry} about={name} t={t} />}
    </li>
  );
}

interface WaitsProps { w: Waiting; h: View; busy: boolean; working: boolean; onAnswer: (yes: boolean) => void; t: T; lang: Lang; children: ReactNode }

/** One repair that waits: what is wrong, what will happen, how far it reaches, and the two answers. */
function Waits({ w, h, busy, working, onAnswer, t, lang, children }: WaitsProps) {
  const from = originText(w, t);
  const seen = evidenceText(w.part, w.evidence, t);
  return (
    <li className="rounded-lg border border-strong bg-raised p-4 text-sm">
      <h3 className="flex flex-wrap items-center gap-x-2 text-base font-semibold">
        <Shape kind="needs" /><bdi>{partName(w.part, t)}</bdi>
        <span className="text-sm font-normal text-stone">{t("health.since", { time: clock(w.since, lang) })}</span>
      </h3>
      <p className="mt-1 max-w-prose">{faultText(w.symptom, t)} {t("health.waits.cause", { cause: causeText(w.cause, t) })}</p>
      {seen.length > 0 && <p className="mt-1 text-stone tabular-nums"><Facts of={seen} /></p>}
      <p className="mt-3 font-semibold">{t("health.waits.will")}</p>
      <p className="mt-0.5 max-w-prose">{willText(w.remedy, h, t)} {t("health.waits.check")}</p>
      {from !== undefined && <p className="mt-1 max-w-prose">{from}</p>}
      <p className="mt-1 text-stone">{t(`health.level.${w.level}`)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onAnswer(true)} className={main}>{t(working ? "guardian.working" : "health.waits.yes")}</button>
        <button type="button" disabled={busy} onClick={() => onAnswer(false)} className={quiet}>{t("health.waits.no")}</button>
      </div>
      {children}
    </li>
  );
}
