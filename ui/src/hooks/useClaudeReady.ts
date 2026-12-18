// Can a Claude chat answer right now? True when one live session proved it with a round trip (GET /api/chat, states), or when
// the headless check of the person's own Claude Code answered (GET /api/chat/claude/state, board amendment of rule 4, 18/12/2026).
// Read every 5 s while the page is visible, and only when Claude is the assistant. undefined until the first read.
import { useEffect, useState } from "react";
import { canAnswer, parseStates } from "../lib/chat.ts";
import { fetchHeadless } from "../lib/claude-headless.ts";

export function useClaudeReady(on: boolean): boolean | undefined {
  const [ready, setReady] = useState<boolean>();
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const pass = (): void => {
      if (document.visibilityState !== "visible") return;
      const channels = fetch("/api/chat", { credentials: "same-origin", cache: "no-store" })
        .then((r) => (r.ok ? r.text() : undefined))
        .then((text) => (text === undefined ? undefined : Object.values(parseStates(text)).some(canAnswer)))
        // silent: a read: no answer means not loaded, the pill keeps what it shows; the next pass asks again
        .catch(() => undefined);
      void Promise.all([channels, fetchHeadless()]).then(([c, h]) => {
        if (!alive) return;
        const headlessOk = h?.check?.ok === true;
        if (c === undefined && h === undefined) return;
        setReady(headlessOk || c === true);
      });
    };
    pass();
    const timer = window.setInterval(pass, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [on]);
  return ready;
}
