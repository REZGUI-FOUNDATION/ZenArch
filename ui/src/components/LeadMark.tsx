// "May lead" on a session's own row (P6-124): a small word when it is a lead, and one quiet button. Making a lead asks
// first and says what that allows and what it does not; taking it back is one click. On the PC only.
import { useState } from "react";
import type { T } from "../lib/i18n.ts";
import { fetchSlots } from "../lib/lead-cap.ts";
import type { LeadSlots } from "../lib/lead-cap.ts";
import { markLead, sessionId } from "../lib/lead-mark.ts";
import { Sure } from "./HealthParts.tsx";

/** The word beside the name. */
export const LeadWord = ({ t }: { t: T }) => <span className="inline-block rounded border border-strong px-1.5 text-xs font-normal whitespace-nowrap">{t("lead.word")}</span>;

const btn = "min-h-7 rounded-md border border-transparent px-2 text-xs whitespace-nowrap text-stone underline underline-offset-2 hover:border-ink hover:text-ink disabled:opacity-50";

export interface Said { bad: boolean; text: string }

export function LeadButton({ session, name, lead, onSaid, t }: { session: string; name: string; lead: boolean; /** What was done, said once above the table. */ onSaid: (s: Said) => void; t: T }) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<{ slots: LeadSlots | undefined }>();
  const save = async (may: boolean) => {
    setBusy(true);
    const r = await markLead(sessionId(session), may);
    setBusy(false);
    setSure(undefined);
    onSaid(r.ok ? { bad: false, text: t(may ? "lead.did.yes" : "lead.did.no", { name }) } : { bad: true, text: t("health.failed", { why: r.why === "" ? t("health.offline") : r.why }) });
  };
  // The limit is read before the question, so it does not jump while you read. No answer: the question comes without it.
  const ask = async () => { setBusy(true); const slots = await fetchSlots(); setBusy(false); setSure({ slots }); };
  return (
    <>
      <button type="button" aria-disabled={busy} aria-label={t(lead ? "lead.stopOf" : "lead.makeOf", { name })} onClick={() => { if (!busy) void (lead ? save(false) : ask()); }} className={btn}>{t(lead ? "lead.stop" : "lead.make")}</button>
      {sure !== undefined && (
        <Sure title={t("lead.sure", { name })} yes={t("lead.make")} busy={busy} t={t} onNo={() => setSure(undefined)} onYes={() => void save(true)}
          lines={[t("lead.sure.may"), t("lead.sure.not"), t("lead.sure.live"), ...(sure.slots === undefined ? [] : [t("lead.sure.cap", { cap: sure.slots.cap, running: sure.slots.running })]), t("lead.sure.back")]} />
      )}
    </>
  );
}
