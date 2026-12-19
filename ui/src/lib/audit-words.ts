// An audit line in plain words (P6-163): who did it and what happened. The raw action code and the target (often an
// id or a hash) are not hidden from the person, only moved under "Details". Pure.
import type { Key, T } from "./i18n.ts";
import { auditEn } from "./i18n-audit.ts";

const has = (key: string): key is Key => Object.hasOwn(auditEn, key);

/** "board", "human" and "human:<name>" are the person at this screen; automations and agents get a plain word. */
export function auditWho(actor: string, t: T): string {
  if (actor === "board" || actor === "human" || actor.startsWith("human:")) return t("audit.who.you");
  if (actor === "zenarch") return t("audit.who.zenarch");
  if (actor.startsWith("automation:")) return t("audit.who.auto");
  if (actor.startsWith("agent:") || actor.startsWith("session:")) return t("audit.who.agent");
  if (actor === "tool" || actor.startsWith("tool:")) return t("audit.who.tool");
  return actor;
}

const AREA: Record<string, string> = { budget: "budgets", tools: "tools", connection: "connection", pair: "connection", "pair-code": "connection" };

/** The sentence of an action; an action with no sentence of its own reads as its area, "refused" added when it was. */
export function auditWhat(action: string, t: T): string {
  const own = `audit.a.${action}`;
  if (has(own)) return t(own);
  const head = action.split(".")[0] ?? "";
  const area = `audit.area.${AREA[head] ?? head}`;
  const word = has(area) ? t(area) : t("audit.area.other");
  return /(^|\.)refused$|-refused$/.test(action) ? `${word} (${t("audit.refused")})` : word;
}
