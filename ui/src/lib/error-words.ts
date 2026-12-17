// What to say, and which one button to offer, for every error code of the local model (P6-134, P6-136). The codes are the
// server's (docs/local-model.md, "Errors you may see", and the steps of POST /api/assistant/connect). Pure: the words are keys.
import type { Key } from "./i18n.ts";

/** What the one button does: ask for the key, look again, choose another model or gateway, send again, or nothing. */
export type Fix = "key" | "search" | "choose" | "retry" | "none";

export interface Words { sentence: Key; button: Key | undefined; fix: Fix }

export const CODES = ["needs-key", "key-refused", "unreachable", "no-model", "quota", "slow", "cut-off", "empty", "stopped", "gateway-error", "bad-answer", "save-failed", "store-failed", "error", "offline"] as const;
export type Code = (typeof CODES)[number];

const TABLE: Record<Code, Words> = {
  "needs-key": { sentence: "cs.err.needs-key", button: "cs.fix.key", fix: "key" },
  "key-refused": { sentence: "cs.err.key-refused", button: "cs.fix.key", fix: "key" },
  unreachable: { sentence: "cs.err.unreachable", button: "cs.fix.search", fix: "search" },
  offline: { sentence: "cs.err.offline", button: "cs.fix.retry", fix: "retry" },
  "no-model": { sentence: "cs.err.no-model", button: "cs.fix.choose", fix: "choose" },
  quota: { sentence: "cs.err.quota", button: "cs.fix.quota", fix: "choose" },
  slow: { sentence: "cs.err.slow", button: "cs.fix.retry", fix: "retry" },
  "cut-off": { sentence: "cs.err.cut-off", button: "cs.fix.retry", fix: "retry" },
  empty: { sentence: "cs.err.empty", button: "cs.fix.retry", fix: "retry" },
  "gateway-error": { sentence: "cs.err.gateway-error", button: "cs.fix.retry", fix: "retry" },
  "bad-answer": { sentence: "cs.err.bad-answer", button: "cs.fix.choose", fix: "choose" },
  "save-failed": { sentence: "cs.err.save-failed", button: "cs.fix.retry", fix: "retry" },
  "store-failed": { sentence: "cs.err.save-failed", button: "cs.fix.retry", fix: "retry" },
  error: { sentence: "cs.err.error", button: "cs.fix.retry", fix: "retry" },
  stopped: { sentence: "cs.err.stopped", button: undefined, fix: "none" },
};

const isCode = (c: string): c is Code => (CODES as readonly string[]).includes(c);

/** The words of a code. An unknown code gets the general sentence and "Try again", never silence. */
export const wordsOf = (code: string | undefined): Words => (code !== undefined && isCode(code) ? TABLE[code] : TABLE.error);

/** The code of a chat error text, for an old server that sent no code: "HTTP 401" and the plain sentences of the table in docs. */
export function codeOfText(error: string): Code {
  if (error === "offline") return "offline";
  if (/^HTTP (401|403)$/.test(error)) return "key-refused";
  if (error === "HTTP 404") return "no-model";
  if (error === "HTTP 429") return "quota";
  if (/could not reach/.test(error)) return "unreachable";
  if (/took too long/.test(error)) return "slow";
  if (/cut off|ended early/.test(error)) return "cut-off";
  if (/empty reply/.test(error)) return "empty";
  if (error === "stopped") return "stopped";
  if (/did not answer with JSON/.test(error)) return "bad-answer";
  return "gateway-error";
}
