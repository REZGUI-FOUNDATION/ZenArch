// The timer of the chat check (src/core/chat-ready.ts): every few seconds each live chat session that has not proved it
// can answer gets one hidden check message. Cheap when no session runs: one directory read. When the state of the chats
// changes (a chat became ready, stopped answering or ended) `onChange` runs once, so the `model` health part is checked
// at once instead of at the next round.
import { chatStates, probeTick } from "../core/chat-ready.ts";

export function startChatProbe(home: string, everyMs = 5000, now: () => number = Date.now, onChange?: () => void): { stop(): void } {
  let last = JSON.stringify(chatStates(home, now()));
  const timer = setInterval(() => {
    try {
      probeTick(home, now());
      const states = JSON.stringify(chatStates(home, now()));
      if (states !== last) {
        last = states;
        onChange?.();
      }
    } catch (e) {
      console.error("[zenarch] chat check failed:", (e as Error).message);
    }
  }, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
