// "Claude chat is not answering. Use FreeLLMAPI for the chat?": when Claude is the assistant, a Claude chat started and did not answer,
// and a local model is connected and up, the cockpit offers it once. Only the person's Yes (or the "always" they saved) switches
// the assistant. Pure apart from the saved "always".
import type { ClaudeChat } from "./claude-chat.ts";

const KEY = "zenarch:claude-fallback-always";

export interface FallbackFacts { target: "claude" | "local"; chat: ClaudeChat; localEnabled: boolean; localDown: boolean }

/** True when the offer should show. */
export const fallbackOffered = (f: FallbackFacts): boolean => f.target === "claude" && f.chat === "no-answer" && f.localEnabled && !f.localDown;

export function readAlways(s: Pick<Storage, "getItem"> | undefined = safe()): boolean {
  try { return s?.getItem(KEY) === "1"; } catch {
    // silent: blocked storage: no "always" is kept
    return false;
  }
}

export function saveAlways(on: boolean, s: Pick<Storage, "setItem" | "removeItem"> | undefined = safe()): void {
  try { if (on) s?.setItem(KEY, "1"); else s?.removeItem(KEY); } catch {
    // silent: blocked storage: the choice holds until the page closes
  }
}

function safe(): Storage | undefined {
  try { return globalThis.localStorage; } catch {
    // silent: no storage here
    return undefined;
  }
}
