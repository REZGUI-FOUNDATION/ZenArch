// The risk mark of a permission request (P2-023): a circle filled one quarter more for each level, the level
// (L0 to L4) and its word. The shape and the word carry the meaning; colour only repeats it for L3 and L4.
// A request with no level says so in words, never guessed.
import { riskStep } from "../lib/decisions.ts";
import type { RiskLevel } from "../lib/decisions.ts";
import type { T } from "../lib/i18n.ts";

/** A circle filled `step` quarters (0 empty, 4 full), drawn left to right whatever the page direction. */
function Pie({ step }: { step: number }) {
  const r = 5;
  const end = (step / 4) * 2 * Math.PI;
  const x = 6 + r * Math.sin(end);
  const y = 6 - r * Math.cos(end);
  return (
    <svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3 shrink-0" style={{ direction: "ltr" }}>
      <circle cx="6" cy="6" r={r} fill={step >= 4 ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.2" />
      {step > 0 && step < 4 && <path d={`M6 6 L6 1 A${r} ${r} 0 ${step > 2 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`} fill="currentColor" />}
    </svg>
  );
}

export function RiskMark({ level, t, wide = false }: { level?: RiskLevel | undefined; t: T; wide?: boolean }) {
  if (level === undefined) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-hairline px-1.5 text-[11px] text-stone" title={t("inbox.riskNone")}>
        <span aria-hidden>?</span>{wide ? t("inbox.riskNone") : <span className="sr-only">{t("inbox.riskNone")}</span>}
      </span>
    );
  }
  const step = riskStep(level);
  const word = t(`risk.${level}`);
  const tone = step >= 3 ? "border-torii text-torii" : "border-hairline text-stone";
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 text-[11px] ${tone}`} title={`${level}: ${word}`}>
      <Pie step={step} /><span className="font-medium tabular-nums">{level}</span>
      {wide ? <span>{word}</span> : <span className="sr-only">{word}</span>}
    </span>
  );
}
