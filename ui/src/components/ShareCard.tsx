// The one card that offers a repair to others (P6-103): the exact file, a title and a reason the human may change, and
// three answers. Share now opens the filled-in page of the project on GitHub; the last button there is the human's.
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import type { T } from "../lib/i18n.ts";
import { faultText, willSteps } from "../lib/health-words.ts";
import { editedText, MAX_LINE, symptomOf } from "../lib/share.ts";
import type { Offer, Opened, ShareDone } from "../lib/share.ts";
import { main, quiet } from "./HealthParts.tsx";

const field = "w-full rounded-md border border-strong bg-paper px-3 py-1.5 text-sm";
const box = "mt-4 rounded-lg border border-strong bg-raised p-4 text-sm";

export function ShareCard({ offer, others, busy, onSend, onOpened, t }: { offer: Offer; others: number; busy: boolean; onSend: (body: object) => Promise<ShareDone>; onOpened: (o: Opened) => void; t: T }) {
  const [title, setTitle] = useState(offer.title);
  const [reason, setReason] = useState(offer.reason);
  const share = async () => {
    const r = await onSend({ op: "open", id: offer.id, ...(title === offer.title ? {} : { title }), ...(reason === offer.reason ? {} : { reason }) });
    if (!r.ok || r.opened === undefined) return;
    window.open(r.opened.url, "_blank", "noopener,noreferrer"); // still inside the human's click; if the browser stops it, the link in the next card opens it
    onOpened(r.opened);
  };
  const answer = async (op: "later" | "never") => { if ((await onSend({ op, id: offer.id })).ok) document.getElementById("share-title")?.focus({ preventScroll: true }); };
  return (
    <section aria-labelledby="share-offer" className={box}>
      <h3 id="share-offer" className="text-base font-semibold">{t("share.offer")}</h3>
      <p className="mt-1 max-w-prose">{faultText(symptomOf(offer.id), t)} {willSteps(stepsIn(offer.text), t)} {t("share.offer.worked")}</p>
      <label className="mt-3 block"><span className="font-semibold">{t("share.offer.name")}</span>
        <input dir="ltr" lang="en" value={title} maxLength={MAX_LINE} onChange={(e) => setTitle(e.target.value)} aria-describedby="share-words" className={`${field} mt-1`} /></label>
      <label className="mt-3 block"><span className="font-semibold">{t("share.offer.reason")}</span>
        <textarea dir="ltr" lang="en" rows={3} value={reason} maxLength={MAX_LINE} onChange={(e) => setReason(e.target.value.replace(/\n/g, " "))} aria-describedby="share-words" className={`${field} mt-1`} /></label>
      <p id="share-words" className="mt-1 text-xs text-stone">{t("share.offer.words")}</p>
      <h4 id="share-file" className="mt-3 font-semibold">{t("share.offer.file")}</h4>
      <pre dir="ltr" tabIndex={0} aria-labelledby="share-file" className="mt-1 max-h-72 overflow-auto rounded-md border border-hairline bg-sunken p-3 font-mono text-xs">{editedText(offer, title, reason)}</pre>
      <p className="mt-3 max-w-prose">{t("share.offer.public")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void share()} className={main}>{t("share.offer.yes")}</button>
        <button type="button" disabled={busy} onClick={() => void answer("later")} className={quiet}>{t("share.offer.later")}</button>
        <button type="button" disabled={busy} onClick={() => void answer("never")} className={quiet}>{t("share.offer.never")}</button>
      </div>
      {others > 0 && <p className="mt-2 text-xs text-stone">{t("share.offer.more", { n: others })}</p>}
    </section>
  );
}

/** The steps named in the file, for the sentence above it. */
function stepsIn(text: string): string[] {
  try {
    const steps = (JSON.parse(text) as { steps?: unknown }).steps;
    return Array.isArray(steps) ? steps.map(String) : [];
  } catch {
    return [];
  }
}

/** After Share now: what is left to do on the page, and the file to paste when it did not fit into the address. */
export function OpenedCard({ opened, onDone, t }: { opened: Opened; onDone: () => void; t: T }) {
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard.writeText(opened.text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => undefined);
  const done = () => { onDone(); document.getElementById("share-title")?.focus({ preventScroll: true }); };
  return (
    <section aria-labelledby="share-opened" className={box}>
      <h3 id="share-opened" ref={focusOnce} tabIndex={-1} className="w-fit text-base font-semibold">{t("share.opened")}</h3>
      {!opened.prefilled && (
        <>
          <p className="mt-1 max-w-prose">{t("share.opened.long")}</p>
          <pre dir="ltr" tabIndex={0} className="mt-2 max-h-56 overflow-auto rounded-md border border-hairline bg-sunken p-3 font-mono text-xs">{opened.text}</pre>
        </>
      )}
      <p className="mt-1 max-w-prose">{t("share.opened.last")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!opened.prefilled && (
          <button type="button" onClick={copy} className={`${main} flex items-center gap-2`}>
            {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}<span aria-live="polite">{t(copied ? "share.opened.copied" : "share.opened.copy")}</span>
          </button>
        )}
        <a href={opened.url} target="_blank" rel="noreferrer noopener" className={`${quiet} inline-flex items-center`}>{t("share.opened.open")}</a>
        <button type="button" onClick={done} className={quiet}>{t("share.opened.done")}</button>
      </div>
    </section>
  );
}

/** The button that held the focus is gone with its card. */
const focusOnce = (el: HTMLElement | null): void => el?.focus({ preventScroll: true });
