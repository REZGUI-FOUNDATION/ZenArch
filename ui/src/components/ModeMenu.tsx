// The permission mode a new Claude chat starts in (P1-046), in the footer like the reference chat.
// The server allow-lists the same words. Bypass permissions is godmode (board amendment 14/12/2026): it asks once more.
import { Check, ChevronDown, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { MODES } from "../lib/claude-choice.ts";
import type { Mode } from "../lib/claude-choice.ts";
import type { Key, T } from "../lib/i18n.ts";

const ITEM = "flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-ink/5 focus-visible:outline-2";

/** The list of modes, with the default first. Used in the footer menu and in the + menu. */
export function ModeList({ t, value, onPick }: { t: T; value: Mode | undefined; onPick: (m: Mode | undefined) => void }) {
  const [warn, setWarn] = useState(false);
  if (warn) return (
    <div role="alertdialog" aria-label={t("mode.bypassPermissions")} className="p-2 text-xs">
      <p className="font-semibold text-torii">{t("mode.bypassPermissions")}</p>
      <p className="mt-1">{t("mode.godWarn")}</p>
      <div className="mt-2 flex gap-2">
        <button type="button" autoFocus onClick={() => { setWarn(false); onPick("bypassPermissions"); }} className="min-h-9 rounded-md bg-torii px-3 text-sm text-paper focus-visible:outline-2">{t("mode.godYes")}</button>
        <button type="button" onClick={() => setWarn(false)} className="min-h-9 rounded-md border border-strong px-3 text-sm focus-visible:outline-2">{t("mode.godNo")}</button>
      </div>
    </div>
  );
  return (
    <>
      {[undefined, ...MODES].map((m) => (
        <button key={m ?? "default"} type="button" role="menuitemradio" aria-checked={m === value}
          onClick={() => (m === "bypassPermissions" && value !== m ? setWarn(true) : onPick(m))} className={`${ITEM} ${m === "bypassPermissions" ? "text-torii" : ""}`}>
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
        <ShieldCheck size={14} aria-hidden className={value === "bypassPermissions" ? "text-torii" : undefined} /><span className={value === "bypassPermissions" ? "text-torii" : undefined}>{t(`mode.${value ?? "default"}` as Key)}</span><ChevronDown size={12} aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label={t("footer.mode")} className="absolute bottom-full end-0 z-40 mb-2 w-64 rounded-lg border border-hairline bg-overlay p-1 shadow-xl">
          <ModeList t={t} value={value} onPick={(m) => { setOpen(false); onPick(m); }} />
        </div>
      )}
    </div>
  );
}
