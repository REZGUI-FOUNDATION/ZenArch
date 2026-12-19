// The Plans place (P7-095): the goal box, the list of plans and the board of the one picked. PC only: the routes refuse a
// phone. The first list is read with GET /api/plans; after that the `plan` event of the live stream keeps it current
// (useLive turns it into a window event, so this page opens no second connection).
import { useCallback, useEffect, useState } from "react";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { doneCount, fetchPlans, parsePlansText, PLANS_EVENT } from "../lib/plan-board.ts";
import type { PlanView } from "../lib/plan-board.ts";
import { planCopies } from "../lib/plan-copies.ts";
import { PlanBoard } from "./PlanBoard.tsx";
import { PlanGoal } from "./PlanGoal.tsx";
import { Reading } from "./WaitingMark.tsx";

export function Plans({ t, lang, godmode }: { t: T; lang: Lang; godmode: boolean }) {
  const [plans, setPlans] = useState<PlanView[]>();
  const [picked, setPicked] = useState<string>();
  const load = useCallback(() => void fetchPlans().then((p) => { if (p !== undefined) setPlans(p); }), []);
  useEffect(() => {
    load();
    const on = (e: Event): void => {
      const list = parsePlansText(String((e as CustomEvent<unknown>).detail));
      if (list !== undefined) setPlans(list);
    };
    addEventListener(PLANS_EVENT, on);
    return () => removeEventListener(PLANS_EVENT, on);
  }, [load]);
  const current = plans?.find((p) => p.id === picked) ?? (picked === undefined ? plans?.[0] : undefined);
  const copies = planCopies(plans ?? []);
  const replace = (p: PlanView): void => setPlans((all) => (all ?? []).map((x) => (x.id === p.id ? p : x)));
  return (
    <section aria-labelledby="plans-title" className="py-6">
      <h1 id="plans-title" className="text-2xl font-semibold">{t("plan.title")}</h1>
      <p className="mt-1 max-w-[65ch] text-sm text-stone">{t("plan.lead")}</p>
      <div className="mt-4 max-w-3xl">
        <PlanGoal t={t} godmode={godmode} onMade={(id) => { setPicked(id); load(); }} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label={t("plan.list")}>
          <h2 className="text-sm font-semibold">{t("plan.list")}</h2>
          {plans === undefined && <Reading t={t} label={t("wait.read")} className="py-3" />}
          {plans?.length === 0 && <p className="mt-2 text-sm text-stone">{t("plan.list.empty")}</p>}
          <ul className="mt-2 flex flex-col gap-1.5">
            {plans?.map((p) => (
              <li key={p.id}>
                <button type="button" aria-current={current?.id === p.id ? "true" : undefined} onClick={() => setPicked(p.id)}
                  className={`w-full rounded-md border px-3 py-2 text-start text-sm transition-colors ${current?.id === p.id ? "border-ink bg-raised" : "border-hairline hover:border-ink"}`}>
                  <span className="line-clamp-2 break-words font-semibold"><bdi>{p.title !== "" ? p.title : p.goal}</bdi></span>
                  <span className="mt-0.5 block text-xs text-stone">{copies.has(p.id) && <span title={t("plan.copyHint")} className="me-1 rounded-full border border-hairline px-1.5 font-semibold text-ink">{t("plan.copy")}<span className="sr-only">: {t("plan.copyHint")}</span></span>}{t(`plan.state.${p.state}` as Key)} · {t("plan.list.steps", { done: doneCount(p), n: p.steps.length })}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          {current !== undefined ? <PlanBoard key={current.id} plan={current} t={t} lang={lang} onPlan={replace} /> : plans !== undefined && plans.length > 0 && <p className="text-sm text-stone">{t("plan.pick")}</p>}
        </div>
      </div>
    </section>
  );
}
