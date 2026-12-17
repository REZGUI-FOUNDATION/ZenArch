// The Claude tile in the connect screen (P6-134): the existing connect flow (the plan, a backup, an undo) in plain words.
// It talks to the same routes as the Settings card. Nothing is changed until the person presses the button.
import { useState } from "react";
import { groupChanges, postConnect } from "../lib/connect-claude.ts";
import type { Plan } from "../lib/connect-claude.ts";
import type { Key, T } from "../lib/i18n.ts";

export function ClaudePlan({ t, plan, onConnected, onRead }: { t: T; plan: Plan; onConnected: () => void; onRead: () => void }) {
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<string>();
  if (plan.state !== "plan") return null;
  const go = async (): Promise<void> => {
    setBusy(true);
    setBad(undefined);
    const r = await postConnect("/api/connect-claude", plan.planId);
    setBusy(false);
    if (r.ok) onConnected();
    else { setBad(r.why === "" ? t("connect.offline") : r.why); onRead(); }
  };
  return (
    <div>
      <p>{t("cs.claude.plain")}</p>
      <ul className="mt-2 list-disc ps-5 text-sm">{groupChanges(plan.changes).map((g) => <li key={g.key}>{t(`connect.sum.${g.key}` as Key, { n: g.n })}</li>)}</ul>
      {bad !== undefined && <p role="alert" className="mt-2 text-sm text-torii">{t("connect.failed", { why: bad })}</p>}
      <button type="button" disabled={busy} onClick={() => void go()} className="mt-3 min-h-10 rounded-lg border border-ink px-4 text-sm font-semibold transition-transform active:scale-[0.97] disabled:opacity-50">{t(busy ? "cs.claude.working" : "cs.claude.go")}</button>
    </div>
  );
}
