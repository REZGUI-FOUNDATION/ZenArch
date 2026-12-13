// The ZenArch mark (docs/brand): an arc in torii above three dots in ink. Never recoloured.
export function Mark({ size = 24, title }: { size?: number; title?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M3.5 12.5a8.5 8.5 0 0 1 17 0" fill="none" className="stroke-torii" strokeWidth="2.6" strokeLinecap="round" />
      <g className="fill-ink">
        <circle cx="5.5" cy="19" r="2.2" />
        <circle cx="12" cy="19" r="2.2" />
        <circle cx="18.5" cy="19" r="2.2" />
      </g>
    </svg>
  );
}
