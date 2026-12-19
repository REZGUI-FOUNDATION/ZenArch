// Settings card for the policy (P2-115): the first three days only watch. The fixed deny list already holds;
// what would have asked is counted per rule. The human turns the policy on, with one confirm; it never turns
// itself on.
import { ruleName } from "../lib/policy-words.ts";
import { useEffect, useState } from "react";
import { changePolicy, getPolicy } from "../lib/policy.ts";
import type { PolicyResult, PolicyView } from "../lib/policy.ts";
import type { T } from "../lib/i18n.ts";
import { Reading } from "./WaitingMark.tsx";

const small = "rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";

export function PolicyCard({ t }: { t: T }) {
  const [view, setView] = useState<PolicyView>();
  const [why, setWhy] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const take = (r: PolicyResult) => {
    if (r.ok) {
      setView(r.view);
      setWhy(undefined);
    } else setWhy(r.why);
  };
  useEffect(() => {
    let alive = true;
    void getPolicy().then((r) => alive && take(r));
    return () => { alive = false; };
  }, []);
  const w = view?.watch;
  return (
    <section aria-labelledby="policy-title" className="border-b border-hairline py-5">
      <h2 id="policy-title" className="font-semibold">{t("policy.title")}</h2>
      {w === undefined ? (
        why === undefined ? <Reading t={t} label={t("policy.loading")} className="mt-2" /> : <p className="mt-2 text-sm text-stone">{t("policy.failed", { why })}</p>
      ) : (
        <>
          <p className="mt-2 text-sm">{w.state === "on" ? t("policy.on") : w.ready ? t("policy.watchDone") : t("policy.watching", { days: w.daysLeft })}</p>
          {w.rules.length > 0 && (
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-start text-xs text-stone"><th className="py-1 text-start font-normal">{t("policy.rule")}</th><th className="text-end font-normal">{t("policy.counted")}</th><th className="text-end font-normal">{t("policy.denied")}</th></tr></thead>
              <tbody>{w.rules.map((r) => <tr key={r.rule} className="border-t border-hairline"><td className="py-1" title={r.rule}>{ruleName(r.rule, t)}</td><td className="text-end tabular-nums">{r.counted}</td><td className="text-end tabular-nums">{r.denied}</td></tr>)}</tbody>
            </table>
          )}
          {w.state === "watching" && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!confirm ? (
                <button type="button" className={small} onClick={() => setConfirm(true)}>{t("policy.turnOn")}</button>
              ) : (
                <>
                  <span className="text-sm">{t("policy.turnOnSure")}</span>
                  <button type="button" className={`${small} bg-ink text-paper`} onClick={() => void changePolicy({ op: "turn-on" }).then((r) => { take(r); setConfirm(false); })}>{t("policy.confirm")}</button>
                  <button type="button" className="text-sm text-stone hover:text-ink" onClick={() => setConfirm(false)}>{t("decision.back")}</button>
                </>
              )}
            </div>
          )}
          {why !== undefined && <p role="alert" className="mt-2 text-xs text-torii">{t("policy.failed", { why })}</p>}
        </>
      )}
    </section>
  );
}
