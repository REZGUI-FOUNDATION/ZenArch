// Permission requests answered from the cockpit (P2-007, #177): one card per request, with the tool, the
// short input, the session, the project and the time left before the agent's own prompt takes over.
import { useState } from "react";
import { useNow } from "../hooks/useNow.ts";
import { answerDecision, project, secondsLeft } from "../lib/decisions.ts";
import type { Decision } from "../lib/decisions.ts";
import type { T } from "../lib/i18n.ts";
import { Shape } from "./Status.tsx";

const button = "min-h-9 rounded-md px-3 text-sm font-medium focus-visible:outline-2 transition-transform duration-150 active:scale-[0.97] disabled:opacity-50";

function Card({ d, t, now }: { d: Decision; t: T; now: number }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | undefined>();
  const left = secondsLeft(d, now);
  const name = project(d.cwd);
  const answer = async (behavior: "allow" | "deny") => {
    setBusy(true);
    setWhy(undefined);
    const r = await answerDecision(d.id, behavior);
    // On success the stream removes the card; on a refusal say why and let the agent's own prompt decide.
    if (!r.ok) {
      setWhy(r.why);
      setBusy(false);
    }
  };
  return (
    <li className="rounded-lg border border-hairline border-s-2 border-s-torii bg-paper p-4">
      <p className="flex items-center gap-2 font-semibold">
        <Shape kind="needs" />
        {t("decision.title", { tool: d.tool })}
        <span className="ms-auto shrink-0 whitespace-nowrap text-xs font-normal tabular-nums text-stone">{left > 0 ? t("decision.left", { s: left }) : t("decision.over")}</span>
      </p>
      {d.input !== "" && <pre dir="ltr" className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-raised px-2 py-1.5 font-mono text-xs">{d.input}</pre>}
      <p className="mt-2 flex items-baseline gap-2 text-sm">
        {name !== undefined && <bdi>{name}</bdi>}
        {d.session !== undefined && <bdi className="font-mono text-xs text-stone">{d.session.slice(0, 8)}</bdi>}
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy || left === 0} onClick={() => void answer("allow")} className={`${button} bg-ink text-paper`}>{t("decision.allow")}</button>
        <button type="button" disabled={busy || left === 0} onClick={() => void answer("deny")} className={`${button} border border-strong`}>{t("decision.deny")}</button>
      </div>
      {why !== undefined && <p role="alert" className="mt-2 text-xs text-torii">{t("decision.failed", { why })}</p>}
    </li>
  );
}

/** The cards, oldest first; the clock ticks every second only while one is shown. */
export function Decisions({ list, t }: { list: Decision[]; t: T }) {
  const now = useNow(1000);
  return <>{list.map((d) => <Card key={d.id} d={d} t={t} now={now} />)}</>;
}
