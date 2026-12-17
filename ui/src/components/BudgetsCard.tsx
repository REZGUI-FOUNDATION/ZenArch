// Settings card "Budgets" (P4-061, design docs/design/P4-006-budgets-secret-check.md): the human lists, adds and
// removes budget rules. Warn adds a line; stop makes the engine refuse the session's next request. Adding a stop
// asks once more. The state is shown by word, never by colour alone. The server checks and audits every change.
import { useEffect, useState } from "react";
import { fetchBudgets, ruleOf, saveBudgets } from "../lib/budgets.ts";
import type { Budget, Draft } from "../lib/budgets.ts";
import { METRICS } from "../lib/budgets.ts";
import type { Key, T } from "../lib/i18n.ts";
import { Reading } from "./WaitingMark.tsx";

const btn = "min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";
const field = "min-h-10 rounded-md border border-strong bg-paper px-2 py-1.5 text-sm focus-visible:outline-2";
const EMPTY: Draft = { scope: "all", name: "", metric: "tool-calls", limit: "", action: "warn" };

export function BudgetsCard({ t }: { t: T }) {
  const [rules, setRules] = useState<Budget[]>();
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [asking, setAsking] = useState<number | "add">();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; key: Key; vars?: Record<string, string> }>();
  useEffect(() => {
    let alive = true;
    void fetchBudgets().then((r) => { if (alive) { setRules(r); setLoaded(true); } });
    return () => { alive = false; };
  }, []);
  const save = async (next: Budget[], done: () => void): Promise<void> => {
    setBusy(true);
    const r = await saveBudgets(next);
    setBusy(false);
    setAsking(undefined);
    if (r.ok) {
      setRules(r.rules);
      done();
      setNote({ bad: false, key: "budgets.saved" });
    } else setNote({ bad: true, key: "budgets.failed", vars: { why: r.why === "" ? t("budgets.offline") : r.why } });
  };
  const add = (): void => {
    const r = ruleOf(draft);
    if (!r.ok) return setNote({ bad: true, key: r.why === "name" ? "budgets.badName" : "budgets.badLimit" });
    if (draft.action === "stop" && asking !== "add") return setAsking("add");
    void save([...(rules ?? []), r.rule], () => setDraft(EMPTY));
  };
  const set = (patch: Partial<Draft>): void => { setDraft({ ...draft, ...patch }); setAsking(undefined); setNote(undefined); };
  const scopeText = (r: Budget): string => (r.project !== undefined ? `${t("budgets.scope.project")}: ${r.project}` : r.agent !== undefined ? `${t("budgets.scope.agent")}: ${r.agent}` : t("budgets.scope.all"));
  return (
    <section aria-labelledby="budgets-title" className="border-b border-hairline py-5">
      <h2 id="budgets-title" className="font-semibold">{t("budgets.title")}</h2>
      <p className="mt-2 text-sm text-stone">{t("budgets.intro")}</p>
      {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`mt-2 text-sm ${note.bad ? "text-torii" : ""}`}>{t(note.key, note.vars)}</p>}
      {!loaded ? <Reading t={t} label={t("budgets.loading")} className="mt-2" /> : rules === undefined ? <p role="alert" className="mt-2 text-sm text-torii">{t("budgets.unread")}</p> : (
        <>
          {rules.length === 0 ? <p className="mt-2 text-sm text-stone">{t("budgets.none")}</p> : (
            <div className="mt-3 overflow-x-auto rounded-lg border border-hairline">
              <table aria-labelledby="budgets-title" className="w-full text-sm">
                <thead className="border-b border-hairline bg-raised">
                  <tr>{(["budgets.col.scope", "budgets.col.metric", "budgets.col.action"] as Key[]).map((k) => <th key={k} scope="col" className="px-3 py-2 text-start font-semibold">{t(k)}</th>)}<th scope="col" className="px-3 py-2"><span className="sr-only">{t("budgets.remove")}</span></th></tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {rules.map((r, i) => (
                    <tr key={`${i}-${r.metric}-${r.limit}`}>
                      <td className="px-3 py-2"><bdi>{scopeText(r)}</bdi></td>
                      <td className="px-3 py-2">{t("budgets.rule", { metric: t(`budgets.metric.${r.metric}`), limit: r.limit })}</td>
                      <td className="px-3 py-2 font-semibold">{t(`budgets.action.${r.action}`)}</td>
                      <td className="px-3 py-2 text-end">
                        {asking === i ? (
                          <span role="group" aria-label={t("budgets.removeConfirm")} className="inline-flex flex-wrap items-center justify-end gap-2">
                            <span>{t("budgets.removeConfirm")}</span>
                            <button type="button" className={btn} disabled={busy} onClick={() => void save(rules.filter((_, j) => j !== i), () => undefined)}>{t("budgets.removeYes")}</button>
                            <button type="button" className={btn} disabled={busy} onClick={() => setAsking(undefined)}>{t("budgets.cancel")}</button>
                          </span>
                        ) : <button type="button" className={btn} onClick={() => { setAsking(i); setNote(undefined); }}>{t("budgets.remove")}</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <fieldset className="mt-4 rounded-lg border border-hairline p-3">
            <legend className="px-1 text-sm font-semibold">{t("budgets.add")}</legend>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm">{t("budgets.col.scope")}
                <select className={field} value={draft.scope} onChange={(e) => set({ scope: e.target.value as Draft["scope"] })}>
                  {(["all", "project", "agent"] as const).map((s) => <option key={s} value={s}>{t(`budgets.scope.${s}`)}</option>)}
                </select>
              </label>
              {draft.scope !== "all" && (
                <label className="flex flex-col gap-1 text-sm">{t("budgets.name")}
                  <input className={field} dir="ltr" value={draft.name} maxLength={200} aria-describedby="budgets-name-hint" onChange={(e) => set({ name: e.target.value })} />
                </label>
              )}
              <label className="flex flex-col gap-1 text-sm">{t("budgets.measure")}
                <select className={field} value={draft.metric} onChange={(e) => set({ metric: e.target.value as Draft["metric"] })}>
                  {METRICS.map((m) => <option key={m} value={m}>{t(`budgets.metric.${m}`)}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">{t("budgets.limit")}
                <input className={`${field} w-28`} dir="ltr" inputMode="decimal" value={draft.limit} onChange={(e) => set({ limit: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1 text-sm">{t("budgets.col.action")}
                <select className={field} value={draft.action} onChange={(e) => set({ action: e.target.value as Draft["action"] })}>
                  <option value="warn">{t("budgets.action.warn")}</option>
                  <option value="stop">{t("budgets.action.stop")}</option>
                </select>
              </label>
            </div>
            {draft.scope !== "all" && <p id="budgets-name-hint" className="mt-2 text-xs text-stone">{t("budgets.nameHint")}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {asking === "add" && <span role="group" className="text-sm">{t("budgets.stopSure")}</span>}
              <button type="button" className={`${btn} bg-ink text-paper`} disabled={busy} onClick={add}>{t("budgets.add")}</button>
              {asking === "add" && <button type="button" className={btn} disabled={busy} onClick={() => setAsking(undefined)}>{t("budgets.cancel")}</button>}
            </div>
          </fieldset>
        </>
      )}
    </section>
  );
}
