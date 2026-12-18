// The timer of the chat check (src/core/chat-ready.ts): every few seconds each live chat session that has not proved it
// can answer gets one hidden check message. Cheap when no session runs: one directory read.
import { probeTick } from "../core/chat-ready.ts";

export function startChatProbe(home: string, everyMs = 5000, now: () => number = Date.now): { stop(): void } {
  const timer = setInterval(() => {
    try {
      probeTick(home, now());
    } catch (e) {
      console.error("[zenarch] chat check failed:", (e as Error).message);
    }
  }, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
