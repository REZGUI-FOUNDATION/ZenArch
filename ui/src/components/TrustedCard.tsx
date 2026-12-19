// Settings > Trusted folders (P4-063, board answer Q4): where an agent session may edit files without asking.
// The card says what trust allows and what still asks; adding asks once more, and what shows is the server's answer.
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { T } from "../lib/i18n.ts";
import { folderBase } from "../lib/newchat.ts";
import { isTempFolder } from "../lib/policy-words.ts";
import { addTrusted, fetchTrusted, removeTrusted, trustedWhy } from "../lib/trusted.ts";
import type { TrustedEntry, TrustedResult, TrustedView } from "../lib/trusted.ts";
import { Shape } from "./Status.tsx";
import { Reading } from "./WaitingMark.tsx";

const button = "min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";
const field = "min-h-10 w-full rounded-md border border-strong bg-paper px-2 text-sm disabled:opacity-50";
const OTHER = "";

/** A path stays left to right in both languages and shows whole: the human must see exactly what is trusted. */
const Folder = ({ path }: { path: string }) => <code dir="ltr" className="block break-all font-mono text-sm rtl:text-right">{path}</code>;

export function TrustedCard({ t }: { t: T }) {
  const [view, setView] = useState<TrustedView>();
  const [note, setNote] = useState<{ bad: boolean; text: string }>();
  const [picked, setPicked] = useState(OTHER);
  const [typed, setTyped] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const unread = (r: TrustedResult) => { if (!r.ok) setNote({ bad: true, text: t("trusted.unread", { why: trustedWhy(r.why, t) }) }); };
  const keep = (v: TrustedView) => { setView(v); setPicked(v.known[0] ?? OTHER); };
  useEffect(() => {
    let alive = true;
    void fetchTrusted().then((r) => { if (alive) { if (r.ok) keep(r.view); else unread(r); } });
    return () => { alive = false; };
  }, []);
  const folder = picked === OTHER ? typed.trim() : picked;
  const run = async (work: Promise<TrustedResult>, done: string): Promise<void> => {
    setBusy(true);
    const r = await work;
    setBusy(false);
    setAsking(false);
    if (r.ok) { keep(r.view); setTyped(""); }
    setNote(r.ok ? { bad: false, text: done } : { bad: true, text: t("trusted.failed", { why: trustedWhy(r.why, t) }) });
    title.current?.focus(); // the button that was pressed is gone
  };
  const temp = view === undefined ? [] : view.trusted.filter((e) => isTempFolder(e.entry));
  const row = (e: TrustedEntry) => (
    <li key={e.entry} className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <Folder path={e.entry} />
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-stone"><Shape kind={e.works ? "done" : "idle"} />{t(e.works ? "trusted.works" : "trusted.ignored")}</span>
      </div>
      <button type="button" disabled={busy} aria-label={t("trusted.removeLabel", { folder: e.entry })} className={button}
        onClick={() => void run(removeTrusted(e.entry), t("trusted.removed", { folder: folderBase(e.entry) }))}>{t("trusted.remove")}</button>
    </li>
  );
  const ask = (e: FormEvent) => { e.preventDefault(); setNote(undefined); setAsking(true); };
  return (
    <section aria-labelledby="trusted-title" className="border-b border-hairline py-5">
      <h2 id="trusted-title" ref={title} tabIndex={-1} className="font-semibold focus:outline-none">{t("trusted.title")}</h2>
      <p className="mt-2 text-sm">{t("trusted.allows")}</p>
      <p className="mt-2 text-sm">{t("trusted.asks")}</p>
      {view !== undefined && <p role="status" className="mt-2 text-xs text-stone">{t(view.hook === true ? "trusted.hook.on" : view.hook === false ? "trusted.hook.off" : "trusted.hook.unknown")}</p>}
      {view === undefined ? note === undefined && <Reading t={t} label={t("trusted.loading")} className="mt-3" /> : (
        <>
          {view.trusted.length === 0 ? <p className="mt-3 text-sm text-stone">{t("trusted.none")}</p> : (
            <ul className="mt-3 divide-y divide-hairline">
              {view.trusted.filter((e) => !isTempFolder(e.entry)).map(row)}
              {temp.length > 0 && (
                <li className="py-2">
                  <details>
                    <summary className="cursor-pointer text-sm hover:text-ink">{t("trusted.temp", { n: temp.length })}</summary>
                    <p className="mt-1 text-xs text-stone">{t("trusted.tempHint")}</p>
                    <ul className="mt-1 divide-y divide-hairline">
                      {temp.map(row)}
                    </ul>
                  </details>
                </li>
              )}
            </ul>
          )}
          {asking ? (
            <div role="group" aria-labelledby="trusted-sure" className="mt-3 flex flex-col gap-3">
              <p id="trusted-sure" className="text-sm">{t("trusted.sure")}</p>
              <Folder path={folder} />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={busy} className="min-h-10 rounded-md border border-ink bg-ink px-3 py-1.5 text-sm text-paper disabled:opacity-50"
                  onClick={() => void run(addTrusted(folder), t("trusted.added", { folder: folderBase(folder) }))}>{t("trusted.yes")}</button>
                <button type="button" autoFocus disabled={busy} className={button} onClick={() => { setAsking(false); title.current?.focus(); }}>{t("trusted.back")}</button>
              </div>
            </div>
          ) : (
            <form onSubmit={ask} className="mt-3 flex max-w-xl flex-col gap-3">
              {view.known.length > 0 && (
                <label className="flex flex-col gap-1 text-sm">{t("trusted.pick")}
                  <select dir="ltr" value={picked} onChange={(e) => setPicked(e.target.value)} className={field}>
                    {view.known.map((f) => <option key={f} value={f}>{`${folderBase(f)}  (${f})`}</option>)}
                    <option value={OTHER}>{t("trusted.other")}</option>
                  </select>
                </label>
              )}
              {picked === OTHER && (
                <label className="flex flex-col gap-1 text-sm">{t("trusted.path")}
                  <input dir="ltr" value={typed} maxLength={1000} spellCheck={false} autoComplete="off" onChange={(e) => setTyped(e.target.value)} className={`${field} font-mono`} />
                </label>
              )}
              <button type="submit" disabled={busy || folder === ""} className={`${button} self-start`}>{t("trusted.add")}</button>
            </form>
          )}
        </>
      )}
      {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`mt-3 text-sm break-words ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
    </section>
  );
}
