// The keyboard shortcuts help: a modal dialog opened with "?" or from Settings. Esc or a click outside closes it.
import { useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import type { T } from "../lib/i18n.ts";
import { SHORTCUTS } from "../lib/welcome.ts";

export function ShortcutsHelp({ t, onClose }: { t: T; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => before?.focus();
  }, []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab") return;
    // Only one control inside: keep focus on it.
    e.preventDefault();
    close.current?.focus();
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-start justify-items-center bg-sunken/60 px-4 pt-[12vh]" role="presentation" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="keys-title" onClick={(e) => e.stopPropagation()} onKeyDown={keys}
        className="w-full max-w-md rounded-xl border border-hairline bg-overlay p-4 shadow-2xl">
        <header className="flex items-center justify-between gap-3">
          <h2 id="keys-title" className="font-semibold">{t("keys.title")}</h2>
          <button ref={close} type="button" onClick={onClose} className="rounded-md border border-strong px-2.5 py-1 text-sm hover:border-ink">{t("keys.done")}</button>
        </header>
        <ul className="mt-3 divide-y divide-hairline text-sm">
          {SHORTCUTS.map((x) => (
            <li key={x.what} className="flex items-center justify-between gap-4 py-2">
              <span>{t(x.what)}</span>
              <span dir="ltr" className="flex shrink-0 gap-1">
                {x.keys.map((k) => <kbd key={k} className="rounded border border-hairline px-1.5 font-mono text-[11px] text-stone">{k}</kbd>)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-stone">{t("keys.note")}</p>
      </div>
    </div>
  );
}
