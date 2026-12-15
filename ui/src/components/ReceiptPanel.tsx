// The receipt panel of a task (P3-062, design P3-008): first what the lead claims, then what ZenArch saw
// (the proof, from signals only), then the effect and the undo line. The claim is the lead's text, shown
// escaped and never as proof. The undo line is text to copy; ZenArch never runs it.
import { useEffect, useState } from "react";
import type { Lang, T } from "../lib/i18n.ts";
import { emptyProof, fetchReceipts } from "../lib/receipts.ts";
import type { ReceiptView } from "../lib/receipts.ts";

const box = "mt-2 rounded border border-hairline bg-raised p-2";

function One({ r, t, lang }: { r: ReceiptView; t: T; lang: Lang }) {
  const when = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(new Date(r.at));
  return (
    <article className="mt-2 border-t border-hairline pt-2 text-xs">
      <p className="text-stone"><bdi className="font-mono">{r.action}</bdi> · {when}</p>
      <h4 className="mt-2 font-semibold">{t("receipt.claim")}</h4>
      {r.claim === undefined ? <p className="text-stone">{t("receipt.noClaim")}</p> : (
        <div className={box}>
          <p className="whitespace-pre-wrap break-words"><bdi>{r.claim.summary}</bdi></p>
          {r.claim.report !== undefined && <pre dir="auto" className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words text-stone">{r.claim.report}</pre>}
        </div>
      )}
      <h4 className="mt-2 font-semibold">{t("receipt.proof")}</h4>
      {emptyProof(r.proof) ? <p className="text-torii">{t("receipt.noProof")}</p> : (
        <ul className={`${box} flex flex-col gap-1`}>
          {r.proof.diff !== undefined && <li><bdi className="font-mono">{r.proof.diff.from.slice(0, 12)}..{r.proof.diff.to.slice(0, 12)}</bdi></li>}
          {r.proof.files.map((f) => <li key={`f${f.path}`}><bdi className="font-mono break-all">{f.path}</bdi>{!f.exists && <span className="ms-2 text-stone">{t("receipt.gone")}</span>}</li>)}
          {r.proof.commands.map((c, i) => <li key={`c${i}`}><span className={c.ok ? "text-stone" : "text-torii"}>{t(c.ok ? "receipt.ran" : "receipt.failed")}</span> <bdi className="font-mono break-all">{c.command}</bdi></li>)}
        </ul>
      )}
      <h4 className="mt-2 font-semibold">{t("receipt.effect")}</h4>
      <p><bdi>{r.effect}</bdi></p>
      <h4 className="mt-2 font-semibold">{t("receipt.undo")}</h4>
      <code dir="ltr" className={`${box} block break-all font-mono`}>{r.undo}</code>
      <p className="mt-1 text-stone">{t("receipt.undoHint")}</p>
    </article>
  );
}

export function ReceiptPanel({ task, t, lang }: { task: string; t: T; lang: Lang }) {
  const [list, setList] = useState<ReceiptView[] | "error">();
  useEffect(() => void fetchReceipts(task).then((v) => setList(v ?? "error")), [task]);
  if (list === undefined) return null;
  if (list === "error") return <p className="mt-2 text-xs text-torii">{t("tasks.offline")}</p>;
  if (list.length === 0) return <p className="mt-2 text-xs text-stone">{t("receipt.none")}</p>;
  return <div>{list.map((r) => <One key={r.id} r={r} t={t} lang={lang} />)}</div>;
}
