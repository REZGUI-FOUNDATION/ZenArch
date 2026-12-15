// Permission requests answered from the cockpit (P2-007, #177): one card per request, with the tool, the
// risk level (P2-023), the short input, the session, the project and the time left before the agent's own prompt takes over.
// Deny opens a short note to the agent (P2-008): Enter sends it (empty is fine), Shift+Enter is a new line,
// Escape goes back.
import { useEffect, useState } from "react";
import { useNow } from "../hooks/useNow.ts";
import { answerDecision, canAlways, effectOf, MESSAGE_MAX, project, secondsLeft } from "../lib/decisions.ts";
import type { Decision } from "../lib/decisions.ts";
import type { T } from "../lib/i18n.ts";
import { RiskMark } from "./RiskMark.tsx";
import { Shape } from "./Status.tsx";

const button = "min-h-11 lg:min-h-9 rounded-md px-3 text-sm font-medium focus-visible:outline-2 transition-transform duration-150 active:scale-[0.97] disabled:opacity-50";

/** `order`: a key press from the Needs-you tab (P2-043); `n` changes on each press, so the same key works twice. */
export function DecisionCard({ d, t, now, order }: { d: Decision; t: T; now: number; order?: { what: "allow" | "deny"; n: number } | undefined }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | undefined>();
  const [note, setNote] = useState<string | undefined>();
  const left = secondsLeft(d, now);
  const name = project(d.cwd);
  const effect = effectOf(d.tool);
  const answer = async (behavior: "allow" | "deny", message?: string, always = false) => {
    setBusy(true);
    setWhy(undefined);
    const r = await answerDecision(d.id, behavior, message?.trim() || undefined, fetch, always);
    // On success the stream removes the card; on a refusal say why and let the agent's own prompt decide.
    if (!r.ok) {
      setWhy(r.why);
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!order || busy || left === 0 || note !== undefined) return;
    if (order.what === "allow") void answer("allow");
    else setNote("");
  }, [order?.n]); // eslint-disable-line react-hooks/exhaustive-deps -- runs once per key press
  return (
    <li className="rounded-lg border border-hairline border-s-2 border-s-torii bg-paper p-4">
      <p className="flex items-center gap-2 font-semibold">
        <Shape kind="needs" />
        {t("decision.title", { tool: d.tool })}
        <span className="ms-auto shrink-0 whitespace-nowrap text-xs font-normal tabular-nums text-stone">{left > 0 ? t("decision.left", { s: left }) : t("decision.over")}</span>
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm"><RiskMark level={d.risk} t={t} wide /><span>{t(effect.key, effect.vars)}</span></p>
      {d.input !== "" && <pre dir="ltr" className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-raised px-2 py-1.5 font-mono text-xs">{d.input}</pre>}
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-sm text-stone">
        <span>{name !== undefined ? t("decision.from", { project: name }) : t("decision.fromSession")}</span>
        {d.session !== undefined && <bdi className="font-mono text-xs">{d.session.slice(0, 8)}</bdi>}
        {d.mode !== undefined && d.mode !== "default" && <span className="text-xs">{t("decision.mode", { mode: d.mode })}</span>}
      </p>
      {note === undefined ? (
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={busy || left === 0} onClick={() => void answer("allow")} className={`${button} bg-ink text-paper`} aria-keyshortcuts={order ? "A" : undefined}>{t("decision.allow")}</button>
          <button type="button" disabled={busy || left === 0} onClick={() => setNote("")} className={`${button} border border-strong`} aria-keyshortcuts={order ? "D" : undefined}>{t("decision.deny")}</button>
          {canAlways(d) && <button type="button" disabled={busy || left === 0} onClick={() => void answer("allow", undefined, true)} title={t("decision.alwaysHint")} className={`${button} ms-auto text-stone hover:text-ink`}>{t("decision.always")}</button>}
        </div>
      ) : (
        <form className="mt-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void answer("deny", note); }}>
          <label className="text-xs text-stone" htmlFor={`note-${d.id}`}>{t("decision.note")}</label>
          <textarea id={`note-${d.id}`} autoFocus rows={2} value={note} maxLength={MESSAGE_MAX} disabled={busy} onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setNote(undefined);
              else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
            }}
            className="resize-none rounded-md border border-strong bg-paper px-2 py-1.5 text-sm focus-visible:outline-2" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || left === 0} className={`${button} bg-ink text-paper`}>{t("decision.sendDeny")}</button>
            <button type="button" disabled={busy} onClick={() => setNote(undefined)} className={`${button} text-stone hover:text-ink`}>{t("decision.back")}</button>
          </div>
        </form>
      )}
      {why !== undefined && <p role="alert" className="mt-2 text-xs text-torii">{t("decision.failed", { why })}</p>}
    </li>
  );
}

/** The cards, oldest first; the clock ticks every second only while one is shown. */
export function Decisions({ list, t }: { list: Decision[]; t: T }) {
  const now = useNow(1000);
  return <>{list.map((d) => <DecisionCard key={d.id} d={d} t={t} now={now} />)}</>;
}
