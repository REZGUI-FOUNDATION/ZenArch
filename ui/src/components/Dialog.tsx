// A small modal dialog: role="dialog" aria-modal, Esc or a click outside closes it, Tab stays inside,
// focus goes in on open and back to where it was on close. It sits at the end of the page, so a bar that sticks to an
// edge and holds the button that opened it never lies above it.
import { useEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE = "button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href], textarea:not(:disabled), [tabindex]:not([tabindex='-1'])";

export function Dialog({ title, closeLabel, onClose, children }: { title: string; closeLabel: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => before?.focus();
  }, []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab") return;
    const items = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-start justify-items-center overflow-y-auto bg-sunken/60 px-4 pt-[8vh]" role="presentation" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onKeyDown={keys}
        className="w-full max-w-lg rounded-xl border border-hairline bg-overlay p-4 shadow-2xl">
        <header className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="min-h-10 rounded-md border border-strong px-3 text-sm hover:border-ink">{closeLabel}</button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
