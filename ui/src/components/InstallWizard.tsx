// The install wizard (task P5-037, design docs/design/P5-005-install.md, board Q12). It lists the bundled
// recipes with every step's exact command and undo. Start asks Yes / No first; while a run goes on the view
// is read again every 2 s, and a step that changes the PC shows its command with Yes / No. "Ready" is shown
// only when the server says the tests passed (lib/wizard.ts).
import { useEffect, useState } from "react";
import type { T } from "../lib/i18n.ts";
import { wizardName, wizardStep } from "../lib/builtin-words.ts";
import { commandLine, parseWizard, stage, stepState, type WizardRecipe, type WizardView } from "../lib/wizard.ts";

const btn = "rounded-md border border-hairline px-3 py-1 text-sm hover:bg-raised disabled:opacity-50";

async function post(path: string, body: unknown): Promise<void> {
  const r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(typeof j["error"] === "string" ? j["error"] : String(r.status));
  }
}

/** `installed(tool)`: that tool already holds what its recipe sets up, so the steps read as done until a run starts. */
export function InstallWizard({ t, installed }: { t: T; installed?: (tool: string) => boolean }) {
  const [view, setView] = useState<WizardView>({ recipes: [] });
  const [ask, setAsk] = useState<WizardRecipe>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);
  const now = stage(view.run);
  const busy = now === "running" || now === "waiting";
  useEffect(() => {
    let alive = true;
    fetch("/api/recipes", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((raw: unknown) => alive && setView(parseWizard(raw)), () => undefined);
    return () => { alive = false; };
  }, [tick]);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setTick((n) => n + 1), 2000);
    return () => clearInterval(timer);
  }, [busy]);
  const act = async (path: string, body: unknown): Promise<void> => {
    setError(undefined);
    try { await post(path, { ...(body as object), confirm: true }); } catch (e) { setError((e as Error).message); }
    setAsk(undefined);
    setTick((n) => n + 1);
  };
  if (view.recipes.length === 0) return null;
  return (
    <div className="border-b border-hairline py-5" role="region" aria-labelledby="wiz-title">
      <h3 id="wiz-title" className="font-semibold">{t("wiz.title")}</h3>
      <p className="mt-1 text-xs text-stone">{t("wiz.help")}</p>
      {view.recipes.map((r) => {
        const run = view.run?.recipe === r.id ? view.run : undefined;
        return (
          <div key={r.id} className="mt-3">
            <p className="text-sm font-medium"><bdi>{wizardName(r, t)}</bdi></p>
            {run === undefined && installed?.(r.tool) === true && <p className="mt-1 text-xs text-stone">{t("wiz.installed")}</p>}
            {r.questions.map((q) => (
              <label key={q.id} className="mt-1 block text-sm">{q.text}{" "}
                {q.kind === "choice"
                  ? <select value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} className="ms-1 rounded-md border border-hairline bg-transparent px-2 py-1"><option value="" />{(q.choices ?? []).map((c) => <option key={c} value={c}>{c}</option>)}</select>
                  : <input value={answers[q.id] ?? ""} maxLength={500} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} className="ms-1 rounded-md border border-hairline bg-transparent px-2 py-1" />}
              </label>
            ))}
            <ol className="mt-2 space-y-1 text-sm">
              {r.steps.map((s) => {
                const st = stepState(s.id, run, installed?.(r.tool) === true);
                return (
                  <li key={s.id}>
                    <bdi>{wizardStep(s, t)}</bdi> <span className="text-stone">({t(`wiz.state.${st}`)})</span>
                    <code dir="ltr" className="block font-mono text-xs">{commandLine(s)}</code>
                    {s.undo && <span className="block text-xs text-stone">{t("wiz.undo", { cmd: commandLine(s.undo) })}</span>}
                    {st === "waiting" && (
                      <span role="alertdialog" aria-live="assertive" className="mt-1 block">{t("wiz.waiting")}{" "}
                        <button type="button" className={btn} onClick={() => void act("/api/recipes/step", { step: s.id, yes: true })}>{t("wiz.yes")}</button>{" "}
                        <button type="button" className={btn} onClick={() => void act("/api/recipes/step", { step: s.id, yes: false })}>{t("wiz.no")}</button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            {run && now === "ready" && <p className="mt-2 text-sm font-medium" role="status">{t("wiz.ready")}</p>}
            {run && now === "failed" && <p className="mt-2 text-sm" role="status">{t("wiz.failed")}{run.error ? ` ${run.error}` : ""}</p>}
            {run && now === "running" && <p className="mt-2 text-sm text-stone" role="status">{t("wiz.running")}</p>}
            {ask?.id === r.id ? (
              <p role="alertdialog" aria-live="assertive" className="mt-2 text-sm">{t("wiz.startConfirm", { name: wizardName(r, t) })}{" "}
                <button type="button" className={btn} onClick={() => void act("/api/recipes/run", { id: r.id, answers })}>{t("wiz.yes")}</button>{" "}
                <button type="button" className={btn} onClick={() => setAsk(undefined)}>{t("wiz.no")}</button>
              </p>
            ) : <button type="button" className={`${btn} mt-2`} disabled={busy} onClick={() => setAsk(r)}>{t("wiz.start")}</button>}
          </div>
        );
      })}
      {error !== undefined && <p className="mt-2 text-sm" role="alert">{t("wiz.error", { error })}</p>}
    </div>
  );
}
