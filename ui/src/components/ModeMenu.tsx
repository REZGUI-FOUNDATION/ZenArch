// The permission mode a new Claude chat starts in (P1-046), in the footer like the reference chat.
// The server allow-lists the same words; "bypass permissions" is never offered (rule 4).
import { Check, ChevronDown, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { MODES } from "../lib/claude-choice.ts";
import type { Mode } from "../lib/claude-choice.ts";
import type { Key, T } from "../lib/i18n.ts";

const ITEM = "flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-ink/5 focus-visible:outline-2";

/** The list of modes, with the default first. Used in the footer menu and in the + menu. */
export function ModeList({ t, value, onPick }: { t: T; value: Mode | undefined; onPick: (m: Mode | undefined) => void }) {
  return (
    <>
      {[undefined, ...MODES].map((m) => (
        <button key={m ?? "default"} type="button" role="menuitemradio" aria-checked={m === value} onClick={() => onPick(m)} className={ITEM}>
          <Check size={14} aria-hidden className={m === value ? "shrink-0" : "invisible shrink-0"} />
          <span className="flex-1">{t(`mode.${m ?? "default"}` as Key)}</span>
        </button>
      ))}
      <p className="px-2 pt-1 pb-1 text-[11px] text-stone">{t("mode.note")}</p>
    </>
  );
}

export function ModeMenu({ t, value, onPick }: { t: T; value: Mode | undefined; onPick: (m: Mode | undefined) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} title={t("footer.mode")} onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 text-xs text-stone hover:bg-ink/5 hover:text-ink focus-visible:outline-2">
        <ShieldCheck size={14} aria-hidden />{t(`mode.${value ?? "default"}` as Key)}<ChevronDown size={12} aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label={t("footer.mode")} className="absolute bottom-full end-0 z-40 mb-2 w-64 rounded-lg border border-hairline bg-overlay p-1 shadow-xl">
          <ModeList t={t} value={value} onPick={(m) => { setOpen(false); onPick(m); }} />
        </div>
      )}
    </div>
  );
}
