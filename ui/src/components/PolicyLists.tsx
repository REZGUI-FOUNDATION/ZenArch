// Settings rows (P2-114): the personal deny list, with add and remove, and the remembered "always allow"
// approvals, with remove. Saved on the server in control/deny.json and control/approvals.json, and audited.
// Hidden when the server has no such routes (an older server).
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { addDenyItem, fetchApprovals, fetchDeny, removeApprovalItem, removeDenyItem } from "../lib/policy-lists.ts";
import type { ApprovalItem, DenyItem, Result } from "../lib/policy-lists.ts";
import type { T } from "../lib/i18n.ts";
import { commandHead } from "../lib/policy-words.ts";

const button = "min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:opacity-50";

/** A long remembered command: its first line, and the whole script behind "Show all". */
function Command({ text, t }: { text: string; t: T }) {
  const c = commandHead(text);
  if (!c.cut) return <code dir="ltr" className="block truncate font-mono text-sm">{text}</code>;
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2">
        <code dir="ltr" className="min-w-0 truncate font-mono text-sm">{c.head}</code>
        <span className="text-xs text-stone underline underline-offset-2 group-open:hidden">{c.more > 0 ? `${t("policy.moreLines", { n: c.more })} · ${t("policy.showAll")}` : t("policy.showAll")}</span>
      </summary>
      <pre dir="ltr" className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-md bg-sunken p-2 font-mono text-xs">{text}</pre>
    </details>
  );
}

function Rows({ t, title, hint, rows, extra }: { t: T; title: string; hint: string; rows: { key: string; text: string; sub: string; remove: () => void }[]; extra?: ReactNode }) {
  return (
    <div className="border-b border-hairline py-5">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-xs text-stone">{hint}</p>
      {rows.length === 0 ? <p className="mt-3 text-sm text-stone">{t("policy.empty")}</p> : (
        <ul className="mt-3 divide-y divide-hairline">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <Command text={r.text} t={t} />
                <span className="text-xs text-stone">{r.sub}</span>
              </div>
              <button type="button" onClick={r.remove} aria-label={t("policy.removeLabel", { text: commandHead(r.text).head })} className={button}>{t("policy.remove")}</button>
            </li>
          ))}
        </ul>
      )}
      {extra}
    </div>
  );
}

export function PolicyLists({ t }: { t: T }) {
  const [deny, setDeny] = useState<DenyItem[]>();
  const [approvals, setApprovals] = useState<ApprovalItem[]>();
  const [draft, setDraft] = useState("");
  const [why, setWhy] = useState<string>();
  useEffect(() => {
    void fetchDeny().then((r) => { if (r.ok) setDeny(r.value); });
    void fetchApprovals().then((r) => { if (r.ok) setApprovals(r.value); });
  }, []);
  const done = <V,>(r: Result<V>, keep: (v: V) => void): boolean => {
    if (r.ok) keep(r.value);
    setWhy(r.ok ? undefined : t("policy.failed", { why: r.why ?? t("policy.offline") }));
    return r.ok;
  };
  const add = async (): Promise<void> => { if (done(await addDenyItem(draft.trim()), setDeny)) setDraft(""); };
  return (
    <>
      {deny !== undefined && (
        <Rows t={t} title={t("policy.denyTitle")} hint={t("policy.denyHint")}
          rows={deny.map((d, i) => ({ key: `${i}:${d.text}`, text: d.text, sub: d.tool ?? t("policy.anyTool"), remove: () => void removeDenyItem(i, d.text).then((r) => done(r, setDeny)) }))}
          extra={(
            <form className="mt-3 flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
              <label className="flex items-center gap-2 text-sm">{t("policy.addText")}
                <input dir="ltr" value={draft} maxLength={300} onChange={(e) => setDraft(e.target.value)} className="w-64 rounded-md border border-strong bg-paper px-2 py-1.5 font-mono text-sm" /></label>
              <button type="submit" disabled={draft.trim() === ""} className={button}>{t("policy.add")}</button>
            </form>
          )} />
      )}
      {approvals !== undefined && (
        <Rows t={t} title={t("policy.approvalsTitle")} hint={t("policy.approvalsHint")}
          rows={approvals.map((a) => ({ key: a.id, text: a.command, sub: `${a.tool} · ${t("policy.inProject", { project: a.project })}`, remove: () => void removeApprovalItem(a.id).then((r) => done(r, setApprovals)) }))} />
      )}
      {why !== undefined && <p role="alert" className="py-2 text-sm text-torii">{why}</p>}
    </>
  );
}
