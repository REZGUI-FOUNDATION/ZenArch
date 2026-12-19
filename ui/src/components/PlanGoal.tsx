// The goal box of the plan board (P7-095): recipe chips, a text field and "Plan it". While the plan is made the "asking"
// step shows; an error shows the sentence of its code, with a button to the connect screen when no model is connected.
import { Plug, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Key, T } from "../lib/i18n.ts";
import { openConnect } from "../lib/connect-call.ts";
import { recipeName } from "../lib/builtin-words.ts";
import { askPlan, fetchRecipes, knownCode } from "../lib/plan-board.ts";
import type { PlanLine, Recipe } from "../lib/plan-board.ts";
import { Reading } from "./WaitingMark.tsx";

const press = "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]";
type Problem = Extract<PlanLine, { kind: "error" }> | { kind: "offline" };

export function PlanGoal({ t, godmode, onMade }: { t: T; godmode: boolean; onMade: (planId: string) => void }) {
  const [goal, setGoal] = useState("");
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipe, setRecipe] = useState<string>();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const abort = useRef<AbortController>(undefined);
  useEffect(() => {
    let live = true;
    void fetchRecipes().then((r) => { if (live) setRecipes(r); });
    return () => { live = false; abort.current?.abort(); };
  }, []);
  const go = async (): Promise<void> => {
    if (asking || goal.trim() === "") return;
    const ctl = new AbortController();
    abort.current = ctl;
    setAsking(true);
    setProblem(undefined);
    let made: string | undefined;
    let failed: Problem | undefined;
    const heard = await askPlan({ goal: goal.trim(), ...(recipe === undefined ? {} : { recipe }), ...(godmode ? { godmode: true } : {}) }, (l) => {
      if (l.kind === "plan") made = l.planId;
      else if (l.kind === "error") failed = l;
    }, ctl.signal);
    setAsking(false);
    if (ctl.signal.aborted) return;
    if (made !== undefined) { setGoal(""); setRecipe(undefined); onMade(made); }
    else setProblem(failed ?? (heard ? { kind: "error", error: "", connect: false } : { kind: "offline" }));
  };
  const sentence = (p: Problem): string => {
    if (p.kind === "offline") return t("plan.err.offline");
    const code = knownCode(p.code);
    return code !== undefined ? t(`plan.err.${code}` as Key) : t("plan.err.other", { why: p.error === "" ? t("plan.err.offline") : p.error });
  };
  const chosen = recipes.find((r) => r.id === recipe);
  return (
    <form onSubmit={(e) => { e.preventDefault(); void go(); }} className="rounded-xl border border-hairline bg-raised p-4">
      <label htmlFor="plan-goal" className="text-sm font-semibold">{t("plan.goal")}</label>
      <p id="plan-goal-hint" className="mt-0.5 text-xs text-stone">{t("plan.goal.hint")}</p>
      {recipes.length > 0 && (
        <div role="group" aria-label={t("plan.recipes")} className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-stone">{t("plan.recipes")}</span>
          {recipes.map((r) => (
            <button key={r.id} type="button" aria-pressed={recipe === r.id} onClick={() => setRecipe(recipe === r.id ? undefined : r.id)}
              className={`min-h-9 rounded-full border px-3 text-sm ${press} ${recipe === r.id ? "border-ink font-semibold" : "border-strong text-stone hover:border-ink hover:text-ink"}`}><bdi>{recipeName(r, t)}</bdi></button>
          ))}
        </div>
      )}
      {chosen !== undefined && <p className="mt-2 text-xs text-stone">{t("plan.recipe.on", { name: recipeName(chosen, t) })} {t("plan.recipe.none")}</p>}
      <textarea id="plan-goal" aria-describedby="plan-goal-hint" rows={3} maxLength={2000} value={goal} onChange={(e) => setGoal(e.target.value)} dir="auto"
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void go(); } }}
        className="mt-3 block w-full resize-y rounded-md border border-strong bg-paper px-3 py-2 text-base focus:border-ink" />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={asking || goal.trim() === ""} className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-ink bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-50 ${press}`}>
          <Sparkles size={16} aria-hidden />{t("plan.go")}
        </button>
        {asking && (
          <>
            <Reading t={t} label={t("plan.asking")} />
            <button type="button" onClick={() => abort.current?.abort()} className={`min-h-10 rounded-md border border-strong px-3 text-sm hover:border-ink ${press}`}>{t("plan.stopAsking")}</button>
          </>
        )}
        {godmode && !asking && <p className="text-xs text-stone">{t("plan.godmode")}</p>}
      </div>
      {problem !== undefined && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-ochre px-3 py-2 text-sm">
          <p className="min-w-0 flex-1 break-words">{sentence(problem)}</p>
          {problem.kind === "error" && problem.connect && (
            <button type="button" onClick={openConnect} className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-strong px-3 hover:border-ink ${press}`}><Plug size={16} aria-hidden />{t("plan.connect")}</button>
          )}
        </div>
      )}
    </form>
  );
}
