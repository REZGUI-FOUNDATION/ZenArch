// The certification level of each shipped adapter (P6-154), from GET /api/adapters. Pure.
export const LEVELS = ["experimental", "compatible", "verified", "deprecated"] as const;
export type Level = (typeof LEVELS)[number];
export interface AdapterLevel { id: string; kind: string; level: Level | null; live?: { date: string; evidence: string } }

export const asLevel = (v: unknown): Level | undefined => (LEVELS as readonly unknown[]).includes(v) ? (v as Level) : undefined;

/** The adapters of the answer; a row that is not the expected shape is dropped. */
export function parseAdapters(v: unknown): AdapterLevel[] {
  const list = (v as { adapters?: unknown } | null)?.adapters;
  if (!Array.isArray(list)) return [];
  return list.flatMap((x): AdapterLevel[] => {
    const e = x as Partial<AdapterLevel> | null;
    if (typeof e?.id !== "string" || typeof e.kind !== "string") return [];
    const level = e.level === null ? null : asLevel(e.level);
    if (level === undefined) return [];
    const l = e.live;
    return [{ id: e.id, kind: e.kind, level, ...(typeof l?.date === "string" && typeof l.evidence === "string" ? { live: { date: l.date, evidence: l.evidence } } : {}) }];
  });
}
