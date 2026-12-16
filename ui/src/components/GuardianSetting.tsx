// Settings row (P6-093): does ZenArch start itself again after a crash? The state is the server's word, never a guess.
import { useEffect, useState } from "react";
import { fetchGuardian, saveGuardian } from "../lib/guardian.ts";
import type { GuardianInfo } from "../lib/guardian.ts";
import type { T } from "../lib/i18n.ts";

export function GuardianSetting({ t }: { t: T }) {
  const [info, setInfo] = useState<GuardianInfo>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  useEffect(() => { void fetchGuardian().then(setInfo); }, []);
  if (info === undefined) return null;
  const flip = async (): Promise<void> => {
    setBusy(true);
    setFailed(undefined);
    const r = await saveGuardian(!info.on);
    setBusy(false);
    if ("why" in r) setFailed(r.why === "" ? t("guardian.offline") : r.why);
    else setInfo(r);
  };
  return (
    <section aria-labelledby="guardian-title" className="border-b border-hairline py-5">
      <h2 id="guardian-title" className="font-semibold">{t("guardian.title")}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <p role="status" className="text-sm">{t(!info.on ? "guardian.off" : info.guarded ? "guardian.on" : "guardian.next")}</p>
        <button type="button" disabled={busy} onClick={() => void flip()}
          className="min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:opacity-50">
          {t(busy ? "guardian.working" : info.on ? "guardian.disable" : "guardian.enable")}
        </button>
      </div>
      {!info.plugins && <p className="mt-2 max-w-prose text-sm">{t("guardian.noPlugins")}</p>}
      {failed !== undefined && <p role="alert" className="mt-2 text-sm text-torii">{t("guardian.failed", { why: failed })}</p>}
      <p className="mt-2 max-w-prose text-xs text-stone">{t("guardian.hint")}</p>
    </section>
  );
}
