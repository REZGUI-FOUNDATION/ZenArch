// What to say, and which one button to offer, for every error code of the local model (P6-134, P6-136). The codes are the
// server's (docs/local-model.md, "Errors you may see", and the steps of POST /api/assistant/connect). Pure: the words are keys.
import type { Key } from "./i18n.ts";

/** What the one button does: ask for the key, look again, choose another model or gateway, send again, or nothing. */
export type Fix = "key" | "search" | "choose" | "retry" | "none";

export interface Words { sentence: Key; button: Key | undefined; fix: Fix }

export const CODES = ["needs-key", "key-refused", "unreachable", "no-model", "quota", "slow", "cut-off", "empty", "stopped", "gateway-error", "bad-answer", "save-failed", "store-failed", "error", "offline",
  "claude-missing", "claude-signin", "claude-limit", "claude-failed", "claude-slow"] as const;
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
  // Headless Claude (board amendment of rule 4, 18/12/2026): the connect screen says how to install or sign in.
  "claude-missing": { sentence: "cs.err.claude-missing", button: "cs.fix.claude", fix: "search" },
  "claude-signin": { sentence: "cs.err.claude-signin", button: "cs.fix.claude", fix: "search" },
  "claude-limit": { sentence: "cs.err.claude-limit", button: undefined, fix: "none" },
  "claude-failed": { sentence: "cs.err.claude-failed", button: "cs.fix.retry", fix: "retry" },
  "claude-slow": { sentence: "cs.err.claude-slow", button: "cs.fix.retry", fix: "retry" },
};

/**
 * The problem code of each gateway error kind (the table of src/core/problems.ts, CHAT_CODE: a test holds them equal). The
 * kinds that only the page knows have none, and show no code.
 */
export const CHAT_PROBLEM: Partial<Record<Code, string>> = {
  unreachable: "ZEN-CHAT-01", "key-refused": "ZEN-CHAT-02", "no-model": "ZEN-CHAT-03", quota: "ZEN-CHAT-04", slow: "ZEN-CHAT-05",
  "cut-off": "ZEN-CHAT-06", empty: "ZEN-CHAT-07", stopped: "ZEN-CHAT-08", "gateway-error": "ZEN-CHAT-09", "bad-answer": "ZEN-CHAT-10",
  // The same codes as FAIL_PROBLEM in src/core/claude-headless.ts.
  "claude-missing": "ZEN-CLAUDE-01", "claude-signin": "ZEN-CLAUDE-02", "claude-limit": "ZEN-CLAUDE-03", "claude-failed": "ZEN-CLAUDE-04", "claude-slow": "ZEN-CLAUDE-05",
};

/** The code to show small beside the sentence of a chat error, or undefined. An unknown kind is the general gateway error. */
export const problemCodeOf = (code: string | undefined): string | undefined => (code === undefined ? undefined : isCode(code) ? CHAT_PROBLEM[code] : CHAT_PROBLEM["gateway-error"]);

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
