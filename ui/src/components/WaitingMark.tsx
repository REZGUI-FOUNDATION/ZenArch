// The moving mark (P6-146): the arc sweeps over the three dots, the one face of every wait. It shows only after 300 ms,
// and after 10 s it adds a line that says what it waits for. The sweep is a rotating wedge seen through a still mask of the
// arc, so only transform and opacity move (styles.css, .wmark). With reduced motion the dots light in turn and the arc stays.
// Colours are the brand's: torii arc, ink dots (paper dots on an ink ground).
import type { ReactNode } from "react";
import { useWaitPhase } from "../hooks/useWaitPhase.ts";
import type { T } from "../lib/i18n.ts";
import { markSize } from "../lib/waiting.ts";

interface Props {
  /** Pixels, 16 to 96. */
  size?: number;
  /** The words for a screen reader: what is going on ("Reading the settings"). */
  label: string;
  /** Shown after 10 s: what the wait is for. */
  what?: string;
  /** Show the words next to the mark from the start (a one-line wait), not only a screen reader. */
  words?: boolean;
  /** "paper": dots in paper, for a dark ground (the send button, the floating button). */
  ground?: "paper" | "ink";
  /** Inside a control that already says what it does (its own aria-label and aria-busy): no status of its own. */
  silent?: boolean;
  /** Shown instead for the first 300 ms. */
  fallback?: ReactNode;
  /** After a minute: the line that says there is no answer. */
  late?: string;
  /** False: nothing is waited for. */
  active?: boolean;
  /** A block in the middle, for a panel that is blank while it reads. */
  block?: boolean;
  className?: string;
}

/** The drawing alone: no timing, no words. */
export function MarkDrawing({ size = 24, ground = "ink", still = false }: { size?: number; ground?: "paper" | "ink"; still?: boolean }) {
  const px = markSize(size);
  return (
    <span aria-hidden className="wmark" data-still={still ? "true" : undefined} style={{ width: px, height: px }}>
      <svg viewBox="0 0 24 24" width={px} height={px} focusable="false">
        <path d="M3.5 12.5a8.5 8.5 0 0 1 17 0" fill="none" className="wmark-arc stroke-torii" strokeWidth="2.6" strokeLinecap="round" />
        <g className={ground === "paper" ? "fill-paper" : "fill-ink"}>
          <circle className="wmark-dot" cx="5.5" cy="19" r="2.2" />
          <circle className="wmark-dot" cx="12" cy="19" r="2.2" style={{ animationDelay: "0.25s" }} />
          <circle className="wmark-dot" cx="18.5" cy="19" r="2.2" style={{ animationDelay: "0.5s" }} />
        </g>
      </svg>
      <span className="wmark-sweep"><span className="wmark-comet" /></span>
    </span>
  );
}

export function WaitingMark({ size = 24, label, what, words = false, ground = "ink", silent = false, fallback, late: tLate = "", active = true, block = false, className = "" }: Props) {
  const phase = useWaitPhase(active);
  const shown = phase !== "none";
  const face = shown ? <MarkDrawing size={size} ground={ground} still={phase === "late"} /> : (fallback ?? null);
  if (silent) return <>{face}</>;
  const late = phase === "late";
  const line = (phase === "line" || late) && what !== undefined && what !== "";
  return (
    <span role="status" className={`${block ? "flex flex-col items-center justify-center gap-2 py-8 text-center" : "inline-flex items-center gap-2"} ${className}`}>
      {face}
      {shown && (words || line || late) ? <span className="text-sm text-stone">{late ? (tLate || what || label) : line ? what : label}</span> : shown ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}

/** A card or a list that reads its data for the first time: the mark with the card's own words, and the slow line after 10 s. */
export function Reading({ t, label, className = "" }: { t: T; label: string; className?: string }) {
  return <WaitingMark words size={20} label={label} what={t("wait.read.slow")} late={t("wait.late")} className={className} />;
}
