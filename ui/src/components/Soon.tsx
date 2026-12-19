// A control that is not built yet (P1-033): grey, not clickable, with the phase that brings it in small text.
// The board's rule: every feature of the reference chat appears, and the ones we lack say when they come.
import type { ReactNode } from "react";
import type { T } from "../lib/i18n.ts";

/** `phase` 1 means "soon" (in the current release), otherwise "coming": the person sees no phase number (P6-163). */
export function Soon({ t, icon, label, phase, round }: { t: T; icon: ReactNode; label: string; phase: number; round?: boolean }) {
  const when = phase === 1 ? t("soon.soon") : t("soon.phase", { n: phase });
  return (
    <span role="img" aria-label={`${label} (${when})`} title={`${label} · ${when}`}
      className={`inline-flex min-h-8 shrink-0 cursor-not-allowed select-none items-center gap-1 px-1.5 text-stone/60 ${round ? "rounded-full" : "rounded-md"}`}>
      {icon}
      <span className="text-[10px] leading-none">{when}</span>
    </span>
  );
}
