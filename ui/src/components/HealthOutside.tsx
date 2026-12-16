// The one setting of the repairs (P6-109): may ZenArch repair outside its own folder alone while godmode is allowed?
// It says what holds at this moment, and what is never done in any mode.
import { useState } from "react";
import type { Act } from "../hooks/useHealthAct.ts";
import { OUTSIDE } from "../lib/health.ts";
import type { Health } from "../lib/health.ts";
import type { T } from "../lib/i18n.ts";
import { Failed, Section, Sure } from "./HealthParts.tsx";
import { Choice } from "./Settings.tsx";

export function HealthOutside({ h, act, t }: { h: Health; act: Act; t: T }) {
  const [sure, setSure] = useState(false);
  const { repairOutside, aloneNow } = h.setting;
  const save = async (value: "ask" | "godmode") => {
    await act.run("outside", OUTSIDE, { repairOutside: value, confirm: true });
    setSure(false);
  };
  return (
    <Section id="outside" title={t("health.outside.title")} hint={t("health.outside.hint")}>
      <div className="mt-3">
        <Choice<"ask" | "godmode"> bare named legend={t("health.outside.title")} value={repairOutside} onPick={(v) => (v === "godmode" ? setSure(true) : void save("ask"))}
          options={[["ask", t("health.outside.ask")], ["godmode", t("health.outside.godmode")]]} />
      </div>
      <p className="mt-2 text-sm" role="status">{t(aloneNow ? "health.outside.now" : repairOutside === "godmode" ? "health.outside.nowWaits" : "health.outside.nowAsk")}</p>
      <p className="mt-2 max-w-prose text-sm text-stone">{t("health.outside.never")}</p>
      <Failed act={act} at="outside" t={t} />
      {sure && (
        <Sure title={t("health.outside.sure")} yes={t("health.outside.yes")} busy={act.busy !== undefined} t={t} onNo={() => setSure(false)} onYes={() => void save("godmode")}
          lines={[t("health.outside.sure1"), t("health.outside.sure2"), t("health.outside.never")]} />
      )}
    </Section>
  );
}
