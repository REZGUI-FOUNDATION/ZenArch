// The messages that wait in the box while a reply runs (P6-163, audit item 2.2): each one says it will be sent when the reply
// ends, and can be taken back. They sit inside the box, above the text, because they are not sent yet.
// Motion: a new one eases in by opacity and a short rise (`arrive`, compositor only, still with reduced motion).
import { Clock, X } from "lucide-react";
import type { T } from "../lib/i18n.ts";
import type { Queued } from "../lib/send-queue.ts";

export function QueuedMessages({ t, items, name, onRemove }: { t: T; items: readonly Queued[]; name: string; onRemove: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <ul aria-label={t("chat.queued.list")} className="mb-2 flex flex-col gap-1.5">
      {items.map((q) => (
        <li key={q.id} className="arrive flex items-start gap-2 rounded-xl border border-dashed border-strong px-2.5 py-1.5">
          <Clock size={14} aria-hidden className="mt-0.5 shrink-0 text-stone" />
          <div className="min-w-0 flex-1">
            <p dir="auto" className="line-clamp-2 whitespace-pre-wrap break-words text-sm">{q.text}</p>
            <p role="status" className="text-xs text-stone">{t("chat.queued", { name })}</p>
          </div>
          <button type="button" onClick={() => onRemove(q.id)} aria-label={t("chat.queued.remove")} title={t("chat.queued.remove")}
            className="-m-1 grid size-10 shrink-0 place-items-center rounded-full text-stone transition-transform duration-150 ease-out hover:text-ink active:scale-[0.97] motion-reduce:active:scale-100">
            <X size={16} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
