// The ZenArch mark (docs/brand): an arc in torii above three dots in ink. The logo and the app mark
// are never recoloured. Board decision 13/12/2026: command map nodes alone may carry it in a status colour.
export type Tint = "torii" | "moss" | "ochre" | "stone";
// Whole class names, so Tailwind sees them.
const TINT: Record<Tint, [string, string]> = {
  torii: ["stroke-torii", "fill-torii"], moss: ["stroke-moss", "fill-moss"], ochre: ["stroke-ochre", "fill-ochre"], stone: ["stroke-stone", "fill-stone"],
};

export function Mark({ size = 24, title, tint }: { size?: number; title?: string; tint?: Tint }) {
  const [arc, dots] = tint ? TINT[tint] : ["stroke-torii", "fill-ink"];
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M3.5 12.5a8.5 8.5 0 0 1 17 0" fill="none" className={arc} strokeWidth="2.6" strokeLinecap="round" />
      <g className={dots}>
        <circle cx="5.5" cy="19" r="2.2" />
        <circle cx="12" cy="19" r="2.2" />
        <circle cx="18.5" cy="19" r="2.2" />
      </g>
    </svg>
  );
}
