// The words of a track record (P6-153): facts with counts, never a grade. Pure.
import { count, span } from "./format.ts";
import type { Lang, T } from "./i18n.ts";
import { MIN_FINISHED } from "./register.ts";
import type { Reliability } from "./register.ts";

export function recordLines(r: Reliability, t: T, lang: Lang): string[] {
  const n = (x: number) => count(x, lang);
  if (!r.scored) return [t("record.new", { n: n(r.finished), min: n(MIN_FINISHED) })];
  return [
    t("record.finished", { n: n(r.finished) }),
    t("record.verified", { n: n(r.verified) }),
    t("record.claimed", { n: n(r.claimedOnly) }),
    t("record.sentBack", { n: n(r.sentBacks) }),
    t("record.stops", { n: n(r.stops) }),
    ...(r.avgMinutes === undefined ? [] : [t("record.avg", { n: span(r.avgMinutes, t) })]),
  ];
}
