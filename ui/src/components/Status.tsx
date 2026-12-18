// Status by shape, word and brand colour (docs/ui.md, #88): the colour never comes alone. Torii is "needs you" alone.
import { Mark } from "./Mark.tsx";
import type { Kind } from "../lib/rows.ts";

export function Shape({ kind, className = "" }: { kind: Kind | "done" | "unknown"; className?: string }) {
  const common = { viewBox: "0 0 12 12", width: 12, height: 12, "aria-hidden": true, className: `shrink-0 ${className}` } as const;
  switch (kind) {
    case "working":
      return <svg {...common}><circle cx="6" cy="6" r="4" className="fill-moss" /></svg>;
    case "idle":
      return <svg {...common}><circle cx="6" cy="6" r="3.4" fill="none" className="stroke-stone" strokeWidth="1.4" /></svg>;
    case "stuck":
      return <svg {...common}><path d="M6 1.6 10.8 10H1.2Z" className="fill-ochre" /></svg>;
    case "unknown": // dashed, as on the map: we do not know
      return <svg {...common}><circle cx="6" cy="6" r="3.8" fill="none" className="stroke-stone" strokeWidth="1.4" strokeDasharray="2.2 1.8" /></svg>;
    case "done":
      return <svg {...common}><path d="m2 6.4 2.6 2.6L10 3.4" fill="none" className="stroke-ai" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    case "needs":
      // The whole ZenArch mark, never the arc alone (board 14/12/2026): the human above the agents.
      return <span className={`inline-flex shrink-0 ${className}`}><Mark size={14} /></span>;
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
