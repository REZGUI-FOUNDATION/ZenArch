// The open problems on the page (P6-141): the body of GET /api/problems and of the live `problem` event, and what the one
// button does. The sentence is in both languages from the server's table; the page shows the one it speaks. Pure.
import type { Lang } from "./i18n.ts";
import { whyOf } from "./why.ts";

export const ACTIONS = ["none", "retry", "open-health", "repair", "restart", "open-settings", "connect", "open-link-help"] as const;
export type Action = (typeof ACTIONS)[number];
export type Level = "broken" | "weak" | "info";

export interface Problem {
  code: string; level: Level; action: Action; count: number; seen: boolean; part?: string; last: string;
  sentence: { en: string; ar: string }; doing: { en: string; ar: string };
}

const LEVELS: readonly string[] = ["broken", "weak", "info"];
const CODE = /^ZEN-[A-Z]{2,8}-\d{2}$/;
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const words = (v: unknown): { en: string; ar: string } | undefined => {
  const o = rec(v);
  return typeof o["en"] === "string" && typeof o["ar"] === "string" ? { en: o["en"], ar: o["ar"] } : undefined;
};

/** The open problems of an answer or an event, without the rows that are broken; undefined when it is not a problem list. */
export function parseProblems(v: unknown): Problem[] | undefined {
  const open = rec(v)["open"];
  if (!Array.isArray(open)) return undefined;
  return open.flatMap((row): Problem[] => {
    const o = rec(row);
    const sentence = words(o["sentence"]);
    const doing = words(o["doing"]);
    const { code, level, action, count, seen, last, part } = o;
    if (typeof code !== "string" || !CODE.test(code) || sentence === undefined || doing === undefined) return [];
    if (typeof level !== "string" || !LEVELS.includes(level) || typeof last !== "string") return [];
    return [{ code, level: level as Level, action: (ACTIONS as readonly unknown[]).includes(action) ? (action as Action) : "open-health", count: typeof count === "number" && count > 0 ? Math.floor(count) : 1, seen: seen === true, last, sentence, doing, ...(typeof part === "string" ? { part } : {}) }];
  });
}

/** The same, from the text of an event or an answer. */
export function parseProblemsText(text: string): Problem[] | undefined {
  try {
    return parseProblems(JSON.parse(text));
  } catch {
    // silent: a broken problem event is skipped; the next one, or the next read, replaces it
    return undefined;
  }
}

/** What the one button does, through a place that already exists. `retry` reads the list again after the person has seen it. */
export type Go = { kind: "none" } | { kind: "again" } | { kind: "page"; hash: string } | { kind: "connect" };

/**
 * The route of each action of the table. No action of the table has a route of its own that a notice may call without a
 * question (a repair and a restart ask first, on the Health page), so those open Health too, as does any word we do not know.
 */
export function goOf(action: string): Go {
  switch (action) {
    case "none": return { kind: "none" };
    case "retry": return { kind: "again" };
    case "open-settings": return { kind: "page", hash: "#settings" };
    case "open-link-help": return { kind: "page", hash: "#agents" };
    case "connect": return { kind: "connect" };
    default: return { kind: "page", hash: "#health" };
  }
}

/** The word on the button. A fault to try again, and one with nothing to press, end in "Got it": the sentence says what to do. */
export const labelOf = (action: string): "seen" | "settings" | "tools" | "connect" | "health" =>
  action === "retry" || action === "none" ? "seen" : action === "open-settings" ? "settings" : action === "open-link-help" ? "tools" : action === "connect" ? "connect" : "health";

/**
 * The faults of one chat reply (a used-up plan, a failed or cut reply): shown inside the chat they belong to, with their one
 * button, never as a notice on every page (P6-163, audit 18/12/2026). They stay in the problem list of the Health page.
 */
export const IN_CHAT: ReadonlySet<string> = new Set(["ZEN-CLAUDE-03", "ZEN-CLAUDE-04", "ZEN-CLAUDE-05"]);

/** What the page shows: the problems still unseen, the broken first, at most `max`; the rest is a number. */
export function toShow(all: readonly Problem[], max = 3): { shown: Problem[]; more: number } {
  const rank = (p: Problem): number => (p.level === "broken" ? 0 : p.level === "weak" ? 1 : 2);
  const open = all.filter((p) => !p.seen && !IN_CHAT.has(p.code)).sort((a, b) => rank(a) - rank(b));
  return { shown: open.slice(0, max), more: Math.max(0, open.length - max) };
}

export const sentenceOf = (p: Problem, lang: Lang): string => p.sentence[lang];
export const doingOf = (p: Problem, lang: Lang): string => p.doing[lang];

export type SeenResult = { ok: true; open: Problem[] } | { ok: false; why: string };

/** "I saw it": POST /api/problems/seen. The answer carries the list as it is now. Never throws. */
export async function markSeen(p: Pick<Problem, "code" | "part">, doFetch: typeof fetch = fetch): Promise<SeenResult> {
  let res: Response;
  try {
    res = await doFetch("/api/problems/seen", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(p.part === undefined ? { code: p.code } : { code: p.code, part: p.part }) });
  } catch {
    return { ok: false, why: "offline" };
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    // silent: the status below says what went wrong; a body that is not JSON adds nothing
    body = undefined;
  }
  if (!res.ok) return { ok: false, why: whyOf(res.status, body).slice(0, 200) };
  return { ok: true, open: parseProblems(body) ?? [] };
}
