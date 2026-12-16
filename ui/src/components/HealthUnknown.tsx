// Faults ZenArch has no answer to (P6-101, design docs/design/P6-090-self-repair.md, part 6): the whole text that would
// leave, who would get it, and two answers. It offers nothing that cannot be done now, and says why.
import { useState } from "react";
import type { ReactNode } from "react";
import type { Act } from "../hooks/useHealthAct.ts";
import { clock } from "../lib/format.ts";
import { leadName, UNKNOWN } from "../lib/health.ts";
import type { Health, Learned, UnknownFault, UnknownView } from "../lib/health.ts";
import { evidenceText, faultText, partName, willText } from "../lib/health-words.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { wantLead } from "../lib/lead-mark.ts";
import { Facts, Failed, main, quiet, Section, Sure } from "./HealthParts.tsx";
import { Shape, Status } from "./Status.tsx";

const DOCS = "https://github.com/REZGUI-FOUNDATION/ZenArch/blob/main/docs/";
const box = "mt-2 max-h-72 overflow-auto rounded-md border border-hairline bg-sunken p-3 font-mono text-xs whitespace-pre-wrap";
const Doc = ({ page, children }: { page: string; children: ReactNode }) => <a href={`${DOCS}${page}`} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-torii">{children}</a>;

interface Props { h: Health; act: Act; /** Say what was done, under the title of the page. */ onDone: (said: string, next?: UnknownView) => void; t: T; lang: Lang }

export function HealthUnknown({ h, act, onDone, t, lang }: Props) {
  const u = h.unknown;
  if (u === undefined) return null;
  if (u.damaged) return <Section id="unknown" title={t("unknown.title")}><p className="mt-2 max-w-prose text-sm">{t("unknown.damaged")}</p></Section>;
  if (u.faults.length === 0) return null;
  const send = async (f: UnknownFault, body: object, said: "unknown.did.sent" | "unknown.did.later") => {
    const r = await act.run(`unknown:${f.part}`, UNKNOWN, { part: f.part, ...body });
    if (r.ok) onDone(t(said, { part: partName(f.part, t) }), r.unknown);
    else if (r.unknown !== undefined) onDone("", r.unknown);
  };
  return (
    <Section id="unknown" title={t("unknown.title")}>
      <ul className="mt-3 space-y-3">
        {u.faults.map((f) => (
          <Fault key={f.part} f={f} u={u} busy={act.busy !== undefined} working={act.busy === `unknown:${f.part}`} t={t} lang={lang}
            onSend={(lead) => void send(f, { op: "send", sha256: f.sha256, lead }, "unknown.did.sent")} onLater={() => void send(f, { op: "later" }, "unknown.did.later")}>
            <Failed act={act} at={`unknown:${f.part}`} t={t} />
          </Fault>
        ))}
      </ul>
    </Section>
  );
}

interface FaultProps { f: UnknownFault; u: UnknownView; busy: boolean; working: boolean; onSend: (lead: string) => void; onLater: () => void; t: T; lang: Lang; children: ReactNode }

function Fault({ f, u, busy, working, onSend, onLater, t, lang, children }: FaultProps) {
  const [picked, setPicked] = useState("");
  const lead = u.leads.find((l) => l.id === picked) ?? u.leads.find((l) => l.canReport) ?? u.leads[0];
  const can = u.waits === null && lead !== undefined;
  const seen = evidenceText(f.part, f.evidence, t);
  const text = <pre dir="ltr" tabIndex={0} aria-label={t("unknown.text")} className={box}>{f.text}</pre>;
  const name = (l: (typeof u.leads)[number]) => { const n = leadName(l, u.leads); return "project" in n ? n.project : t("unknown.session", n); };
  return (
    <li className="rounded-lg border border-strong bg-raised p-4 text-sm">
      <h3 className="flex flex-wrap items-center gap-x-2 text-base font-semibold">
        <Shape kind="stuck" /><bdi>{partName(f.part, t)}</bdi>
        <span className="text-sm font-normal text-stone">{t("health.since", { time: clock(f.since, lang) })}</span>
      </h3>
      <p className="mt-1 max-w-prose">{faultText(f.symptom, t)} {t(`unknown.why.${f.why}`)}</p>
      {seen.length > 0 && <p className="mt-1 text-stone tabular-nums"><Facts of={seen} /></p>}
      {can ? (
        <>
          <p className="mt-3 max-w-prose">{t("unknown.offer")}</p>
          <h4 className="mt-3 font-semibold">{t("unknown.text")}</h4>
          {text}
          <p className="mt-2 max-w-prose text-stone">{t("unknown.goes")}</p>
          <label className="mt-3 flex flex-wrap items-center gap-2"><span className="font-semibold">{t("unknown.to")}</span>
            {u.leads.length === 1 ? <bdi>{name(lead)}</bdi> : (
              <select value={lead.id} onChange={(e) => setPicked(e.target.value)} className="min-h-10 rounded-md border border-strong bg-paper px-2">
                {u.leads.map((l) => <option key={l.id} value={l.id}>{name(l)}</option>)}
              </select>
            )}
          </label>
          {!lead.canReport && <p className="mt-2 max-w-prose" role="status">{t("unknown.cannotReport")} <Doc page="autonomy.md">{t("unknown.rules")}</Doc></p>}
        </>
      ) : (
        <>
          <p className="mt-3 max-w-prose">{t(`unknown.wait.${u.waits ?? "not-live"}`)} {u.waits === "no-lead" && <a href="#sessions" onClick={wantLead} className="underline underline-offset-2 hover:text-torii">{t("unknown.lead")}</a>}</p>
          <details className="mt-2"><summary className="w-fit cursor-pointer text-stone">{t("unknown.text")}</summary>{text}</details>
        </>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {can && <button type="button" disabled={busy} onClick={() => onSend(lead.id)} className={main}>{t(working ? "guardian.working" : "unknown.send")}</button>}
        <button type="button" disabled={busy} onClick={onLater} className={quiet}>{t("unknown.later")}</button>
      </div>
      {children}
    </li>
  );
}

const KIND = { sent: "working", text: "idle", proposed: "needs", kept: "done", declined: "idle", ended: "stuck" } as const;

/** What was asked, what came back, and the repairs that came from it. Nothing is shown before the first question. */
export function HealthAsked({ h, act, onDone, t, lang }: Props) {
  const [sure, setSure] = useState<Learned>();
  const u = h.unknown;
  if (u === undefined || (u.asks.length === 0 && u.learned.length === 0)) return null;
  const forget = async (l: Learned) => {
    const r = await act.run(`learned:${l.id}`, UNKNOWN, { op: "forget", id: l.id });
    setSure(undefined);
    if (r.ok) onDone(t("unknown.did.forgot"), r.unknown);
  };
  return (
    <Section id="asked" title={t("asked.title")}>
      {u.asks.length > 0 && (
        <ul className="mt-3 divide-y divide-hairline border-y border-hairline text-sm">
          {u.asks.map((a) => (
            <li key={a.task} className="py-3 [&>p]:max-w-prose">
              <p className="flex flex-wrap items-baseline gap-x-2"><bdi className="font-semibold">{partName(a.part, t)}</bdi><span className="text-stone tabular-nums">{clock(a.at, lang)}</span></p>
              <p className="mt-1">{faultText(a.symptom, t)}</p>
              <p className="mt-1 [&>span]:whitespace-normal"><Status kind={KIND[a.state]} word={t(`asked.state.${a.state}`)} /></p>
              {a.state === "text" && a.why !== null && <p className="mt-1 text-stone">{t("asked.why")} <bdi dir="ltr">{a.why}</bdi></p>}
              {a.answer !== null && (
                <details className="mt-1"><summary className="w-fit cursor-pointer text-stone">{t("asked.answer")}</summary>
                  <p className="mt-2 text-stone">{t("asked.untrusted")}</p><pre dir="auto" tabIndex={0} aria-label={t("asked.answer")} className={box}>{a.answer}</pre></details>
              )}
              <details className="mt-1"><summary className="w-fit cursor-pointer text-stone">{t("unknown.text")}</summary><pre dir="ltr" tabIndex={0} aria-label={t("unknown.text")} className={box}>{a.text}</pre></details>
            </li>
          ))}
        </ul>
      )}
      {u.learned.length > 0 && (
        <>
          <h3 className="mt-5 font-semibold">{t("learned.title")}</h3>
          <ul className="mt-2 divide-y divide-hairline border-y border-hairline text-sm">
            {u.learned.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-72 [&>p]:max-w-prose">
                  <p className="font-semibold">{faultText(l.symptom, t)}</p>
                  <p className="mt-1">{willText(l.id, h, t)} <span className="text-stone">{t(`health.level.${l.level}`)}</span></p>
                  <p className="mt-1">{t(l.kept ? "learned.kept" : "learned.new")}</p>
                  <Failed act={act} at={`learned:${l.id}`} t={t} />
                </div>
                <button type="button" disabled={act.busy !== undefined} onClick={() => setSure(l)} className={quiet}>{t("learned.forget")}</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {sure !== undefined && <Sure title={t("learned.sure")} yes={t("learned.forget")} busy={act.busy !== undefined} t={t} onNo={() => setSure(undefined)} onYes={() => void forget(sure)} lines={[willText(sure.id, h, t), t("learned.sure1")]} />}
    </Section>
  );
}
