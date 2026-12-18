// "Why now?" (P2-093, docs/design/P2-decisions.md section 6): one line on every alert that says why it
// reaches the human at this moment. Every Needs-you entry is at the level "needs a decision". Pure.
import { duration } from "./format.ts";
import type { Lang, T } from "./i18n.ts";
import type { Entry } from "./inbox.ts";
import type { Ask } from "./needs.ts";

/** The cause of one Needs-you entry and how long it has waited, in one line. */
export function whyNow(e: Entry, t: T, lang: Lang): string {
  const d = e.waitMs === undefined ? undefined : duration(e.waitMs, lang);
  const since = (key: "why.asked" | "why.question" | "why.input", vars: Record<string, string> = {}) =>
    d === undefined ? t(`${key}Now`, vars) : t(key, { ...vars, d });
  let cause: string;
  if (e.type === "decision") cause = since("why.asked", { tool: e.d.tool });
  else {
    const a = e.ask;
    if (a.reason === "permission") cause = since("why.asked", { tool: a.tool ?? t("why.someTool") });
    else if (a.reason === "elicitation") cause = since("why.question");
    else if (a.reason === "input" || a.reason === "idle-prompt") cause = since("why.input");
    else if (a.reason === "step") cause = t("why.step");
    else if (a.reason === "board-issue") cause = d === undefined ? t("why.issueNow") : t("why.issue", { d });
    else cause = t("why.approval", { who: a.where ?? a.who });
  }
  return t("why.line", { level: t("level.decision"), cause });
}

/** The notification text: the count, then "why now?" of the newest item when it is known. */
export function alertBody(n: number, newest: Ask | undefined, t: T, lang: Lang): string {
  const count = t("top.waitSome", { n });
  return newest === undefined ? count : `${count} ${t("why.label")} ${whyNow({ type: "ask", key: newest.key, ask: newest }, t, lang)}`;
}
