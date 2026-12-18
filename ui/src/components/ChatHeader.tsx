// Header of the conversation (#142, P6-135): who you talk to, a dot that says if the chat is ready, and the two size buttons
// (full page and fold into the button). The working folder, "Open folder" and "Copy path" live in the project menu under the
// box (P1-041), so the folder shows in one place only.
import { Maximize2, Minimize2, Minus } from "lucide-react";
import type { ChatSize } from "../lib/chat-size.ts";
import type { DockState } from "../lib/chat-size.ts";
import type { ReactNode } from "react";
import type { T } from "../lib/i18n.ts";

const DOT: Record<DockState, string> = { ready: "bg-moss", start: "bg-ochre", off: "bg-stone", down: "bg-torii" };
const BTN = "grid size-10 shrink-0 place-items-center rounded-md text-stone outline-offset-0 transition-transform duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 active:scale-[0.97] motion-reduce:transition-none";

/** `badge`: the protection level of the session in this chat (P6-151). */
export function ChatHeader({ t, title, size, state, onSize, badge }: { t: T; title: string; size: ChatSize; state: DockState; onSize: (s: ChatSize) => void; badge?: ReactNode }) {
  const full = size === "full";
  return (
    <header className="flex shrink-0 items-center gap-1 border-b border-hairline ps-4 pe-1">
      <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
        <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${DOT[state]}`} />
        <span className="truncate">{title === "" ? t("dock.title") : title}</span>
        <span className="sr-only">{t(`dock.${state}`)}</span>
      </h2>
      {badge}
      <button type="button" onClick={() => onSize(full ? "side" : "full")} aria-pressed={full} aria-label={t(full ? "dock.shrink" : "dock.expand")} title={t(full ? "dock.shrink" : "dock.expand")} className={BTN}>
        {full ? <Minimize2 size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
      </button>
      <button type="button" onClick={() => onSize("min")} aria-label={t("dock.minimize")} title={t("dock.minimize")} className={BTN}><Minus size={18} aria-hidden /></button>
    </header>
  );
}
