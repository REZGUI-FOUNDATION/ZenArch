// The repairs of the community in this release (P6-109): all of them on or off, each one on or off, where each comes
// from, and the files that were left out. Off is one click; on says first what it allows.
import { useState } from "react";
import type { Act } from "../hooks/useHealthAct.ts";
import { SHARED } from "../lib/health.ts";
import type { Health, SharedRepair } from "../lib/health.ts";
import { willText } from "../lib/health-words.ts";
import type { T } from "../lib/i18n.ts";
import { Failed, Section, Sure } from "./HealthParts.tsx";

const box = "size-4 shrink-0 accent-ink";

export function HealthShared({ h, act, t }: { h: Health; act: Act; t: T }) {
  const [sure, setSure] = useState<SharedRepair | "all">();
  const { off, repairs, problems } = h.shared;
  const busy = act.busy !== undefined;
  const turn = async (on: boolean, id?: string) => {
    if (busy) return; // not `disabled`: that would take the focus away from the switch
    await act.run(`shared:${id ?? "all"}`, SHARED, { on, ...(id === undefined ? {} : { id }), ...(on ? { confirm: true } : {}) });
    setSure(undefined);
  };
  return (
    <Section id="shared" title={t("health.shared.title")} hint={t(repairs.length === 0 ? "health.shared.none" : "health.shared.hint")}>
      {repairs.length > 0 && (
        <>
          <label className="mt-3 flex min-h-10 w-fit cursor-pointer items-center gap-2 text-sm font-semibold">
            <input type="checkbox" role="switch" className={box} checked={!off} onChange={(e) => (e.target.checked ? setSure("all") : void turn(false))} />
            {t("health.shared.all")}<span className="font-normal text-stone">{t(off ? "health.shared.allOff" : "health.shared.allOn")}</span>
          </label>
          <Failed act={act} at="shared:all" t={t} />
          <ul className="mt-2 divide-y divide-hairline border-y border-hairline text-sm">
            {repairs.map((r) => (
              <li key={r.id} className="py-3">
                <label className={`flex w-fit items-start gap-2 font-semibold ${off ? "" : "cursor-pointer"}`}>
                  <input type="checkbox" role="switch" className={`${box} mt-0.5`} checked={r.on} disabled={off} aria-label={t("health.shared.one", { title: r.title })} onChange={(e) => (e.target.checked ? setSure(r) : void turn(false, r.id))} />
                  <bdi>{r.title}</bdi>
                </label>
                <div className="max-w-prose space-y-1 ps-6 pt-1">
                  <p dir="auto">{r.reason}</p>
                  <p>{willText(r.id, h, t)} <span className="text-stone">{t(`health.level.${r.level}`)}</span></p>
                  <p className="text-stone tabular-nums">{t("health.shared.counts", { n: r.counts.successes, all: r.counts.tries })}{" · "}
                    <a href={r.link} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-ink">{t("health.shared.source")}</a></p>
                  <Failed act={act} at={`shared:${r.id}`} t={t} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {problems.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="w-fit cursor-pointer">{t("health.shared.problems", { n: problems.length })}</summary>
          <p className="mt-1 text-stone">{t("health.shared.problemsHint")}</p>
          <ul className="mt-2 space-y-1" dir="ltr">{problems.map((p) => <li key={`${p.file} ${p.why}`}><code className="font-mono text-xs">{p.file}</code>: {p.why}</li>)}</ul>
        </details>
      )}
      {sure !== undefined && (
        <Sure title={t("health.shared.sure")} yes={t("health.shared.on")} busy={busy} t={t} onNo={() => setSure(undefined)} onYes={() => void turn(true, sure === "all" ? undefined : sure.id)}
          lines={[sure === "all" ? t("health.shared.sureAll") : t("health.shared.sureOne", { title: sure.title })]} />
      )}
    </Section>
  );
}
