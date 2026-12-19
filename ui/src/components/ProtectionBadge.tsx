// The protection level of a session (P6-151): a small badge (an icon and a word, never a colour alone) and, on a tap, one
// sentence on what is covered and one on what is not. "Turn on the guard" shows the command of the existing plan flow
// (`zenarch setup --policy`, which prints the plan and saves the settings file before it writes); this screen writes nothing.
import { Eye, Hand, ShieldCheck, Zap } from "lucide-react";
import { useState } from "react";
import type { T } from "../lib/i18n.ts";
import { coverKeys, GUARD_COMMAND, notSeenOf, offersGuard, shownMode } from "../lib/protection.ts";
import type { Protection, ShownMode } from "../lib/protection.ts";
import { CopyLine } from "./CopyLine.tsx";
import { Dialog } from "./Dialog.tsx";

const ICON = { watched: Eye, asks: Hand, guarded: ShieldCheck, godmode: Zap } as const;
const TONE: Record<ShownMode, string> = { watched: "text-stone", asks: "text-ink", guarded: "text-moss", godmode: "text-torii" };

/** The one word of a session's mode (audit item 2.6): godmode replaces the level, never sits next to it. */
export const modeWord = (p: Protection, t: T): string => { const m = shownMode(p); return m === "godmode" ? t("protect.god") : t(`protect.${m}`); };

/** The words of the explanation, kept in one place so the badge, the chat header and the map say the same thing. */
export function ProtectionDetail({ p, t }: { p: Protection; t: T }) {
  const [plan, setPlan] = useState(false);
  const cover = coverKeys(p);
  const notSeen = notSeenOf(p);
  return (
    <div className="space-y-3 text-sm">
      <p><span className="font-semibold">{t("protect.does")}: </span>{t(cover.does)}</p>
      <p><span className="font-semibold">{t("protect.not")}: </span>{t(cover.not)}</p>
      {notSeen !== undefined && <p className="rounded-md border border-hairline bg-sunken px-3 py-2"><span className="font-semibold">{t("protect.notSeen")} </span>{t(`protect.notSeen.${notSeen}`)}</p>}
      {p.godmode && p.godmodeTestOnly === true && <p className="rounded-md border border-hairline bg-sunken px-3 py-2"><span className="font-semibold">{t("protect.god")}: </span>{`${t("protect.god.test")} ${t("protect.god.why")}`}</p>}
      {offersGuard(p) && (
        <div>
          <button type="button" aria-expanded={plan} onClick={() => setPlan((o) => !o)} className="min-h-10 rounded-md border border-ink px-4 text-sm font-semibold transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 motion-reduce:transition-none">{t("protect.turnOn")}</button>
          {plan && <div className="mt-2"><p className="text-xs text-stone">{t("protect.plan")}</p><CopyLine cmd={GUARD_COMMAND} t={t} /><p className="mt-2 text-xs text-stone">{t("protect.apply")}</p></div>}
        </div>
      )}
    </div>
  );
}

export function ProtectionBadge({ p, name, t, className = "" }: { p: Protection | undefined; name: string; t: T; className?: string }) {
  const [open, setOpen] = useState(false);
  if (p === undefined) return null;
  const mode = shownMode(p);
  const Icon = ICON[mode];
  const word = modeWord(p, t);
  const notSeen = notSeenOf(p);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={t("protect.badge", { level: word })} title={notSeen === undefined ? undefined : `${t("protect.notSeen")} ${t(`protect.notSeen.${notSeen}`)}`}
        className={`inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs transition-transform duration-150 hover:bg-ink/5 active:scale-[0.97] focus-visible:outline-2 motion-reduce:transition-none ${TONE[mode]} ${className}`}>
        <Icon size={13} aria-hidden /><span>{word}</span>
      </button>
      {open && <Dialog title={t("protect.title", { name })} closeLabel={t("protect.close")} onClose={() => setOpen(false)}><ProtectionDetail p={p} t={t} /></Dialog>}
    </>
  );
}

/** The level as a tiny icon inside an SVG (the network map), at the size of its status badge. */
export function ProtGlyph({ p }: { p: Protection }) {
  const mode = shownMode(p);
  const Icon = ICON[mode];
  return <Icon x={-4.5} y={-4.5} width={9} height={9} strokeWidth={2.2} aria-hidden className={mode === "guarded" ? "stroke-moss" : mode === "godmode" ? "stroke-torii" : "stroke-stone"} />;
}
