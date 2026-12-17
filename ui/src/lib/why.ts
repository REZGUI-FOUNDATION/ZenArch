// Turns a failed request into words (P6-121). The libraries give one short text: the server's reason code when it sent
// one, "HTTP 404" when it did not, or "offline". Pure.
import type { T } from "./i18n.ts";
import { whyEn } from "./i18n-why.ts";

export const OFFLINE = "offline";

const FAULT = /^(ZEN-[A-Z]{2,8}-\d{2})(?: ([0-9a-f]{8}))?$/;

/** The reason in a refused answer: its code (with the ref of a fault of the server, P6-141), else its sentence, else the status. */
export function whyOf(status: number, body: unknown): string {
  const o = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  if (typeof o["code"] === "string") return typeof o["ref"] === "string" && FAULT.test(`${o["code"]} ${o["ref"]}`) ? `${o["code"]} ${o["ref"]}` : o["code"];
  return typeof o["error"] === "string" ? o["error"] : `HTTP ${status}`;
}

/**
 * The reason in the text of an error body: the code and ref of a fault of the server (P6-141), else its short sentence,
 * else undefined (the caller then says the status). Never throws.
 */
export function errorText(text: string): string | undefined {
  try {
    const o = JSON.parse(text) as Record<string, unknown> | null;
    const why = whyOf(0, o);
    if (FAULT.test(why)) return why;
    const e = o?.["error"];
    return typeof e === "string" && e !== "" ? e.slice(0, 200) : undefined;
  } catch {
    // silent: the error body only gives a better reason; the status is shown when it cannot be read
    return undefined;
  }
}

/** The words for a reason. A sentence without a code is shown as it came. */
export function whyWords(why: string, t: T): string {
  const fault = FAULT.exec(why);
  if (fault !== null) return `${t("pn.fault")} (${fault[1]}${fault[2] === undefined ? "" : `, ${t("pn.fault.ref", { ref: fault[2] })}`})`;
  const n = /^HTTP (\d+)$/.exec(why)?.[1];
  const key = `why.${n ?? why}`;
  if (key in whyEn) return t(key as keyof typeof whyEn);
  return n === undefined ? why : t("why.status", { n });
}
