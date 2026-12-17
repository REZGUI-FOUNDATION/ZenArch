// The "new version" banner (#111): shown in notify mode only. "Update now" asks the server to install and restart.
import { useState } from "react";
import type { T } from "../lib/i18n.ts";
import { DISMISS_KEY, postInstall, RELOAD_MS, showBanner } from "../lib/update.ts";
import type { UpdateInfo } from "../lib/update.ts";
import { WaitingMark } from "./WaitingMark.tsx";

function stored(): string | null {
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

export function UpdateBanner({ info, t }: { info: UpdateInfo | undefined; t: T }) {
  const [dismissed, setDismissed] = useState(stored);
  const [phase, setPhase] = useState<"idle" | "installing" | "restarting" | "failed">("idle");
  const [why, setWhy] = useState("");
  if (!showBanner(info, dismissed) || info === undefined || info.latest === null) return null;
  const latest = info.latest;
  const install = async () => {
    setPhase("installing");
    const r = await postInstall();
    if (r.ok) {
      setPhase("restarting");
      window.setTimeout(() => location.reload(), RELOAD_MS);
    } else {
      setWhy(r.why ?? "");
      setPhase("failed");
    }
  };
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, latest);
    } catch {
      // silent: blocked storage: hidden until the page closes
    }
    setDismissed(latest);
  };
  const busy = phase === "installing" || phase === "restarting";
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hairline bg-ink px-4 py-2 text-sm text-paper sm:px-6">
      <span className="font-medium">{t("update.available", { latest, current: info.current })}</span>
      {phase === "installing" && <span className="inline-flex items-center gap-2">{t("update.installing")}<WaitingMark words size={20} ground="paper" label={t("wait.update")} what={t("wait.update.slow")} className="[&_span]:text-paper" /></span>}
      {phase === "restarting" && <span>{t("update.restarting")}</span>}
      {phase === "failed" && <span>{t("update.failed")}{why ? `: ${why}` : ""}</span>}
      <button type="button" disabled={busy} onClick={() => void install()} className="rounded-md border border-paper px-3 py-1 hover:bg-paper hover:text-ink disabled:opacity-60">{t("update.now")}</button>
      {!busy && <button type="button" onClick={dismiss} className="ms-auto underline">{t("update.dismiss")}</button>}
    </div>
  );
}
