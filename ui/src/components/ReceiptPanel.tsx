// The receipt panel of a task (P3-062): the claim, then the proof, then the effect and the undo, in that order.
// The claim is the lead's untrusted text: React shows it escaped, and the report stays plain text, never rendered.
// The undo is a line to copy; ZenArch never runs it (docs/receipts.md).
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { clock } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { fetchReceipts, hasUndo, proofLines } from "../lib/receipts.ts";
import type { ProofLine, ReceiptView } from "../lib/receipts.ts";
import { Dialog } from "./Dialog.tsx";

const SIGN: Record<ProofLine["mark"], string> = { ok: "✓", gone: "–", failed: "✗" };
const WORD: Record<ProofLine["mark"], "receipt.ok" | "receipt.gone" | "receipt.failed.cmd"> = { ok: "receipt.ok", gone: "receipt.gone", failed: "receipt.failed.cmd" };

function Part({ title, note, children }: { title: string; note?: string | undefined; children: ReactNode }) {
  return (
    <section className="border-t border-hairline py-3 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {note !== undefined && <p className="text-xs text-stone">{note}</p>}
      <div className="mt-1.5 text-sm">{children}</div>
    </section>
  );
}

function Copy({ text, t }: { text: string; t: T }) {
  const [done, setDone] = useState(false);
  const copy = () => void navigator.clipboard?.writeText(text).then(() => setDone(true), () => setDone(false));
  return <button type="button" onClick={copy} className="min-h-9 shrink-0 rounded-md border border-strong px-3 text-xs hover:border-ink">{t(done ? "receipt.copied" : "receipt.copy")}</button>;
}

function One({ r, t, lang }: { r: ReceiptView; t: T; lang: Lang }) {
  const lines = proofLines(r.proof);
  return (
    <article className="text-start">
      <p className="pb-2 text-xs text-stone">{t("receipt.at", { at: clock(r.at, lang) })}</p>
      <Part title={t("receipt.claim")} note={t("receipt.claimNote")}>
        {r.claim === undefined ? <p className="text-stone">{t("receipt.noClaim")}</p> : <>
          <p className="break-words"><bdi>{r.claim.summary}</bdi></p>
          {r.claim.report !== undefined && r.claim.report !== "" && <details className="mt-1">
            <summary className="cursor-pointer text-xs text-stone">{t("receipt.report")}</summary>
            <pre dir="auto" className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-sunken p-2 text-xs">{r.claim.report}</pre>
          </details>}
        </>}
      </Part>
      <Part title={t("receipt.proof")} note={t("receipt.proofNote")}>
        {lines.length === 0 ? <p>{t("receipt.noProof")}</p> : <ul className="flex flex-col gap-1">
          {lines.map((l, i) => (
            <li key={i} className="flex items-baseline gap-2">
              <span aria-hidden className="w-4 shrink-0 text-center font-semibold">{SIGN[l.mark]}</span>
              <span className="shrink-0 text-xs text-stone">{t(`receipt.${l.kind}`)}</span>
              <bdi className="min-w-0 break-all font-mono text-xs" dir="ltr">{l.text}</bdi>
              <span className="ms-auto shrink-0 text-xs">{t(WORD[l.mark])}</span>
            </li>
          ))}
        </ul>}
      </Part>
      <Part title={t("receipt.effect")}><p className="break-words"><bdi>{r.effect}</bdi></p></Part>
      <Part title={t("receipt.undo")} note={hasUndo(r.undo) ? t("receipt.undoNote") : undefined}>
        {hasUndo(r.undo)
          ? <div className="flex items-start gap-2"><code dir="ltr" className="min-w-0 flex-1 break-all rounded bg-sunken p-2 text-xs">{r.undo}</code><Copy text={r.undo} t={t} /></div>
          : <p>{t("receipt.undoNone")}</p>}
      </Part>
    </article>
  );
}

export function ReceiptPanel({ task, title, t, lang, onClose }: { task: string; title: string; t: T; lang: Lang; onClose: () => void }) {
  const [list, setList] = useState<ReceiptView[] | null>();
  useEffect(() => { void fetchReceipts(task).then((v) => setList(v ?? null)); }, [task]);
  return (
    <Dialog title={t("receipt.title", { task: title })} closeLabel={t("keys.done")} onClose={onClose}>
      {list === undefined && <p className="text-sm text-stone">{t("receipt.loading")}</p>}
      {list === null && <p role="alert" className="text-sm">{t("receipt.failed")}</p>}
      {list !== undefined && list !== null && list.length === 0 && <p className="text-sm">{t("receipt.none")}</p>}
      {list !== undefined && list !== null && list.length > 0 && <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
        {list.map((r) => <One key={r.id} r={r} t={t} lang={lang} />)}
      </div>}
    </Dialog>
  );
}
