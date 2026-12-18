// Can a Claude chat answer right now? True when one live session proved it with a round trip (GET /api/chat, states).
// Read every 5 s while the page is visible, and only when Claude is the assistant. undefined until the first read.
import { useEffect, useState } from "react";
import { canAnswer, parseStates } from "../lib/chat.ts";

export function useClaudeReady(on: boolean): boolean | undefined {
  const [ready, setReady] = useState<boolean>();
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const pass = (): void => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/chat", { credentials: "same-origin", cache: "no-store" })
        .then((r) => (r.ok ? r.text() : undefined))
        .then((text) => { if (alive && text !== undefined) setReady(Object.values(parseStates(text)).some(canAnswer)); })
        // silent: a read: no answer means not loaded, the pill keeps what it shows; the next pass asks again
        .catch(() => undefined);
    };
    pass();
    const timer = window.setInterval(pass, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [on]);
  return ready;
}
