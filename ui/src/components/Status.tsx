// Status by shape and word, never by colour (docs/ui.md). Torii is kept for "needs you" alone.
import type { Kind } from "../lib/rows.ts";

export function Shape({ kind, className = "" }: { kind: Kind | "done"; className?: string }) {
  const common = { viewBox: "0 0 12 12", width: 12, height: 12, "aria-hidden": true, className: `shrink-0 ${className}` } as const;
  switch (kind) {
    case "working":
      return <svg {...common}><circle cx="6" cy="6" r="4" className="fill-ink" /></svg>;
    case "idle":
      return <svg {...common}><circle cx="6" cy="6" r="3.4" fill="none" className="stroke-ink" strokeWidth="1.4" /></svg>;
    case "stuck":
      return <svg {...common}><path d="M6 1.6 10.8 10H1.2Z" className="fill-ink" /></svg>;
    case "done":
      return <svg {...common}><path d="m2 6.4 2.6 2.6L10 3.4" fill="none" className="stroke-ink" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    case "needs":
      // The arc of the ZenArch mark: the human above the agents.
      return <svg {...common}><path d="M1.6 8.6a4.4 4.4 0 0 1 8.8 0" fill="none" className="stroke-torii" strokeWidth="2" strokeLinecap="round" /></svg>;
  }
}

export function Status({ kind, word }: { kind: Kind | "done"; word: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Shape kind={kind} />
      <span>{word}</span>
    </span>
  );
}
