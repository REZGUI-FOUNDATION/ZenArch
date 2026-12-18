// The state of the Claude chat for the connect screen: read GET /api/chat every 5 s while the page is visible.
// undefined until the first read, or when the server did not answer.
import { useEffect, useState } from "react";
import { parseStates } from "../lib/chat.ts";
import { claudeChatOf } from "../lib/claude-chat.ts";
import type { ClaudeChat } from "../lib/claude-chat.ts";

export function useClaudeChat(on: boolean): ClaudeChat | undefined {
  const [state, setState] = useState<ClaudeChat>();
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const pass = (): void => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/chat", { credentials: "same-origin", cache: "no-store" })
        .then((r) => (r.ok ? r.text() : undefined))
        .then((text) => { if (alive && text !== undefined) setState(claudeChatOf(parseStates(text))); })
        // silent: a read: no answer means not loaded, the tile keeps what it shows; the next pass asks again
        .catch(() => undefined);
    };
    pass();
    const timer = window.setInterval(pass, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [on]);
  return state;
}
