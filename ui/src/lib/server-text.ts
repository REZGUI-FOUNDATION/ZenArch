// Server sentences that are fixed English constants (src/core/sitrep.ts) shown in the UI language.
// Known sentences become words; anything else is agent or tool data and is shown as it came.
// test/ui-server-text.test.ts feeds the real server output through these, so a changed sentence fails there.
import type { Key } from "./i18n.ts";

type Tr = (key: Key, vars?: Record<string, string | number>) => string;

/** Why the quota is not recorded (`quotaCell`). */
export function quotaWhy(why: string, t: Tr): string {
  if (why === "no status line data yet") return t("quota.why.none");
  if (why === "no usage window in the status line data") return t("quota.why.window");
  return why;
}

/** A session's blocker (`blockerOf`): "API error[: detail]", "repeated tool failures", "silent for N min". */
export function blockerText(blocker: string, t: Tr): string {
  if (blocker === "API error") return t("blocker.apiError");
  if (blocker.startsWith("API error: ")) return t("blocker.apiErrorWhy", { why: blocker.slice("API error: ".length) });
  if (blocker === "repeated tool failures") return t("blocker.failures");
  const m = /^silent for (\d+) min$/.exec(blocker);
  return m ? t("blocker.silent", { n: m[1]! }) : blocker;
}
