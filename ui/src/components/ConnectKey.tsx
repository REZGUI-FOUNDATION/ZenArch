// The one key field (P6-134). Pasting starts the connection at once; typing needs Enter or the button. The key lives in the
// field only: it is sent once and cleared, never put in the state of the page, and it is a password field.
import { useEffect, useRef } from "react";
import type { T } from "../lib/i18n.ts";

/** Gateways whose key page has its own words: which page, in one sentence. */
const WHERE = { omniroute: ["cs.key.open.omniroute", "cs.key.where.omniroute"] } as const;

interface Props { t: T; name: string; page: string; again: boolean; onKey: (key: string) => void; kind?: string | undefined; /** The key is in the gateway's own app: the server may take it with a click, and it never reaches this page. */ onApp?: () => void }

export function ConnectKey({ t, name, page, again, onKey, kind, onApp }: Props) {
  const where = kind !== undefined && kind in WHERE ? WHERE[kind as keyof typeof WHERE] : undefined;
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  const send = (value: string): void => {
    const key = value.trim();
    if (box.current) box.current.value = "";
    if (key !== "") onKey(key);
  };
  return (
    <div>
      {onApp !== undefined && (
        <div className="mb-3">
          <button type="button" onClick={onApp} className="min-h-11 w-full rounded-xl bg-ink px-4 text-base font-semibold text-paper transition-transform duration-150 active:scale-[0.97]">{t("cs.key.app", { name })}</button>
          <p className="mt-1.5 text-sm text-stone">{t("cs.key.app.note")}</p>
        </div>
      )}
      <p>{t(again ? "cs.key.again" : "cs.key.ask", { name })}</p>
      {where !== undefined && <p className="mt-1 text-sm text-stone">{t(where[1])}</p>}
      <div className="mt-2 flex gap-2">
        <input ref={box} type="password" dir="ltr" autoComplete="off" spellCheck={false} placeholder={t("cs.key.ph")} aria-label={t("cs.key.label", { name })}
          onPaste={(e) => { const v = e.clipboardData.getData("text"); if (v.trim() !== "") { e.preventDefault(); send(v); } }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); send(e.currentTarget.value); } }}
          className="min-h-11 w-full min-w-0 rounded-lg border border-strong bg-paper px-3 py-2.5" />
        <button type="button" onClick={() => send(box.current?.value ?? "")} className="min-h-11 shrink-0 rounded-lg border border-ink px-3 text-sm font-semibold transition-transform active:scale-[0.97]">{t("cs.key.send")}</button>
      </div>
      <p className="mt-2"><a href={page} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center text-sm underline underline-offset-4">{where === undefined ? t("cs.key.open", { name }) : t(where[0])}</a></p>
      <p className="text-sm text-stone">{t("cs.key.hint")}</p>
    </div>
  );
}
