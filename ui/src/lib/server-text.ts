// Server sentences that are fixed English constants (src/core/sitrep.ts) shown in the UI language.
// Known sentences become words; anything else is agent or tool data and is shown as it came.
// test/ui-server-text.test.ts feeds the real server output through these, so a changed sentence fails there.
import { span } from "./format.ts";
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
  return m ? t("blocker.silent", { d: span(Number(m[1]), t) }) : blocker;
}

const TITLES: readonly (readonly [RegExp, Key])[] = [
  [/^(.+) waits for an answer$/, "arrived.t.decision"],
  [/^A step for you in (.+)$/, "arrived.t.step"],
  [/^A message from a paired chat$/, "arrived.t.pairedChat"],
  [/^A message from (.+)$/, "arrived.t.message"],
  [/^A webhook call from a webhook$/, "arrived.t.someWebhook"],
  [/^A webhook call from (.+)$/, "arrived.t.webhook"],
  [/^You kept a photo$/, "arrived.t.photo"],
  [/^You kept a screenshot$/, "arrived.t.screenshot"],
  [/^You kept a voice$/, "arrived.t.voice"],
  [/^You kept a link$/, "arrived.t.link"],
  [/^You kept a link to (.+)$/, "arrived.t.linkTo"],
];

/** The title of an inbox item (`src/core/inbox.ts`). A masked or unknown one is shown as it came. */
export function arrivedTitle(title: string, t: Tr): string {
  for (const [pattern, key] of TITLES) {
    const m = pattern.exec(title);
    if (m) return m[1] === undefined ? t(key) : t(key, { what: m[1] });
  }
  return title;
}
