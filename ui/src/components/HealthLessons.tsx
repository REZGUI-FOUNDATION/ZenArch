// What ZenArch learned from its repairs (P6-109): the counts behind each one, an offer to let one run alone (with a
// confirm that says what that allows), and one click to take a lesson back.
import { useState } from "react";
import type { Act } from "../hooks/useHealthAct.ts";
import { clock } from "../lib/format.ts";
import { LESSON } from "../lib/health.ts";
import type { Health, Lesson } from "../lib/health.ts";
import { askText, faultText, lessonText, willText } from "../lib/health-words.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { Failed, main, quiet, Section, Sure } from "./HealthParts.tsx";

const idOf = (l: Lesson) => `lesson:${l.symptom}:${l.remedy}`;

export function HealthLessons({ h, act, onSaid, t, lang }: { h: Health; act: Act; onSaid: (s: string) => void; t: T; lang: Lang }) {
  const [sure, setSure] = useState<Lesson>();
  const send = async (l: Lesson, op: "promote" | "refuse" | "undo") => {
    const r = await act.run(idOf(l), LESSON, { symptom: l.symptom, remedy: l.remedy, op, ...(op === "promote" ? { confirm: true } : {}) });
    setSure(undefined);
    if (!r.ok) return;
    onSaid(t("health.did.saved"));
    requestAnimationFrame(() => document.getElementById("health-lessons")?.focus({ preventScroll: true })); // the buttons that held the focus are gone
  };
  const list = [...h.lessons].sort((a, b) => Number(b.proposed) - Number(a.proposed) || b.last.at.localeCompare(a.last.at));
  const busy = act.busy !== undefined;
  return (
    <Section id="lessons" title={t("health.lessons.title")} hint={t(list.length === 0 ? "health.lessons.none" : "health.lessons.hint")}>
      {list.length > 0 && (
        <ul className="mt-3 divide-y divide-hairline border-y border-hairline text-sm">
          {list.map((l) => (
            <li key={idOf(l)} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-72 [&>p]:max-w-prose">
                <p className="font-semibold">{faultText(l.symptom, t)}</p>
                <p className="mt-1">{willText(l.remedy, h, t)}</p>
                <p className="mt-1 text-stone tabular-nums">{lessonText(l, t)} · {t("health.lessons.last", { time: clock(l.last.at, lang) })}</p>
                <p className="mt-1">{askText(l, h.setting.aloneNow, t)}. <span className="text-stone">{t(`health.level.${l.level}`)}</span></p>
                {l.proposed && (
                  <>
                    <p className="mt-2 font-semibold">{t("health.lessons.offer", { n: l.successesInARow })}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" disabled={busy} onClick={() => setSure(l)} className={main}>{t("health.lessons.promote")}</button>
                      <button type="button" disabled={busy} onClick={() => void send(l, "refuse")} className={quiet}>{t("health.lessons.refuse")}</button>
                    </div>
                  </>
                )}
                <Failed act={act} at={idOf(l)} t={t} />
              </div>
              {l.state !== "none" && <button type="button" disabled={busy} onClick={() => void send(l, "undo")} className={quiet}>{t("health.lessons.undo")}</button>}
            </li>
          ))}
        </ul>
      )}
      {sure !== undefined && (
        <Sure title={t("health.lessons.sure")} yes={t("health.lessons.promote")} busy={busy} t={t} onNo={() => setSure(undefined)} onYes={() => void send(sure, "promote")}
          lines={[willText(sure.remedy, h, t), t("health.lessons.sure1"), ...(sure.level === 3 ? [t("health.lessons.sure3")] : []), t("health.lessons.sure4")]} />
      )}
    </Section>
  );
}
