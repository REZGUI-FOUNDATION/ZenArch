// Turns a failed request into words (P6-110). The libraries give one short text: the server's reason code when it sent
// one, "HTTP 404" when it did not, or "offline". Pure.
import type { T } from "./i18n.ts";
import { whyEn } from "./i18n-why.ts";

export const OFFLINE = "offline";

/** The reason in a refused answer: its code, else its sentence, else the status. */
export function whyOf(status: number, body: unknown): string {
  const o = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  if (typeof o["code"] === "string") return o["code"];
  return typeof o["error"] === "string" ? o["error"] : `HTTP ${status}`;
}

/** The words for a reason. A sentence without a code is shown as it came. */
export function whyWords(why: string, t: T): string {
  const n = /^HTTP (\d+)$/.exec(why)?.[1];
  const key = `why.${n ?? why}`;
  if (key in whyEn) return t(key as keyof typeof whyEn);
  return n === undefined ? why : t("why.status", { n });
}
