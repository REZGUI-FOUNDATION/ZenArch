// The Telegram alerts switch of the agents repos card (P5-075). On writes the autonomy allow rule on the server.
import { useEffect, useState } from "react";
import { type Alerts, readAlerts, saveAlerts } from "../lib/agents-repo-names.ts";
import type { T } from "../lib/i18n.ts";

export function RepoAlertsSwitch({ t, onPair }: { t: T; onPair?: (() => void) | undefined }) {
  const [alerts, setAlerts] = useState<Alerts>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { void readAlerts().then(setAlerts); }, []);
  if (alerts === undefined) return null;
  const flip = async (on: boolean): Promise<void> => {
    setBusy(true);
    const next = await saveAlerts(on);
    setBusy(false);
    setFailed(next === undefined);
    if (next !== undefined) setAlerts(next);
  };
  return (
    <div className="mt-5 border-t border-hairline pt-4">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
        <input type="checkbox" role="switch" className="size-4 accent-ink" checked={alerts.on} disabled={busy} onChange={(e) => void flip(e.target.checked)} />
        {t("repoAlerts.label")}
      </label>
      <p className="mt-2 text-sm text-stone">{t("repoAlerts.what")}</p>
      <p className="mt-1 text-sm text-stone">
        {t("repoAlerts.pair")}{" "}
        {onPair !== undefined && <button type="button" onClick={onPair} className="underline underline-offset-2 hover:text-torii">{t("repoAlerts.pairGo")}</button>}
      </p>
      <p role="status" className="mt-2 text-sm">{t(`repoAlerts.state.${alerts.state}`)}</p>
      {failed && <p role="alert" className="mt-1 text-sm text-torii">{t("repoAlerts.failed")}</p>}
    </div>
  );
}
