// What a person is told about the Claude chat on this computer, from the proven state of each live session
// (GET /api/chat, chat-ready.ts): a round trip, never screen text. Pure, no DOM.
import { canAnswer } from "./chat.ts";

/** ready: a chat answered a check. checking: one started and has not answered yet. none: no chat yet. no-answer: one started and did not answer. */
export type ClaudeChat = "ready" | "checking" | "none" | "no-answer";

export function claudeChatOf(states: Readonly<Record<string, string>>): ClaudeChat {
  const all = Object.values(states);
  if (all.some(canAnswer)) return "ready";
  if (all.includes("no-answer")) return "no-answer";
  if (all.some((s) => s === "starting" || s === "checking")) return "checking";
  return "none";
}

/** The word under the Claude tile, as a key. */
export const CLAUDE_CHAT_WORD = {
  ready: "cs.claude.chat.ready", checking: "cs.claude.chat.checking", none: "cs.claude.chat.none", "no-answer": "cs.claude.chat.no",
} as const satisfies Record<ClaudeChat, string>;

/** The dot: ready is green, not answering is red, the rest wait. */
export const claudeChatDot = (c: ClaudeChat): "ready" | "key" | "bad" => (c === "ready" ? "ready" : c === "no-answer" ? "bad" : "key");
