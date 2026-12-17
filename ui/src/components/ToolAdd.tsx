// "Add by hand" (P6-145): one question, an address or a folder. The server checks it at once and the answer is the same row as
// the search gives, or a plain sentence with its code. A found tool with no adapter says so and links its page.
import { useEffect, useRef, useState } from "react";
import type { T } from "../lib/i18n.ts";
import { addTool } from "../lib/tools.ts";
import type { Failure, ToolRow } from "../lib/tools.ts";
import { Fail, ToolItem } from "./ToolItem.tsx";
import { WaitingMark } from "./WaitingMark.tsx";

export function ToolAdd({ t }: { t: T }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [row, setRow] = useState<ToolRow>();
  const [fail, setFail] = useState<Failure>();
  const input = useRef<HTMLInputElement>(null);
  // The dialog puts focus on its first control; the question is the thing to type in.
  useEffect(() => { const id = setTimeout(() => input.current?.focus(), 0); return () => clearTimeout(id); }, []);
  const check = async (): Promise<void> => {
    const v = text.trim();
    if (v === "" || busy) return;
    setBusy(true);
    setRow(undefined);
    setFail(undefined);
    // A whole path (a drive letter, a slash, a tilde-less absolute path) is a folder; everything else is an address.
    const a = await addTool(/^[a-z]:[\\/]|^[\\/]/i.test(v) && !/^[a-z]+:\/\//i.test(v) ? { folder: v } : { address: v });
    setBusy(false);
    if ("row" in a) setRow(a.row);
    else setFail(a);
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void check(); }}>
      <p className="text-xs text-stone">{t("tools.addHelp")}</p>
      <label className="mt-3 block text-sm">{t("tools.addLabel")}
        <input ref={input} dir="ltr" value={text} maxLength={300} spellCheck={false} onChange={(e) => setText(e.target.value)} placeholder="http://127.0.0.1:3100"
          className="mt-1 block w-full rounded-md border border-hairline bg-transparent px-2 py-2 font-mono text-sm" />
      </label>
      <div className="mt-2 flex items-center gap-3">
        <button type="submit" disabled={busy || text.trim() === ""} className="min-h-9 rounded-md border border-strong px-3 text-sm transition-transform duration-150 ease-out hover:border-ink active:scale-[0.97] focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50">{t("tools.addGo")}</button>
        {busy && <WaitingMark words size={16} label={t("tools.checking")} what={t("tools.searching.slow")} late={t("wait.late")} />}
      </div>
      {fail !== undefined && <><Fail f={fail} t={t} /><p className="mt-1 text-sm text-stone">{t("tools.addNot")}</p></>}
      {row !== undefined && <ul className="mt-3" aria-label={t("tools.addFound", { name: row.name })}><ToolItem r={row} t={t} onChange={setRow} /></ul>}
    </form>
  );
}
