// Does a permission request wait for the human right now (GET /api/decisions)? Read every 3 s, only while `on` (headless
// Claude waits for its first word) and the page is visible, so the chat can say "Claude waits for your permission" instead
// of "the model is slow". false until the first read.
import { useEffect, useState } from "react";

export function usePendingAsk(on: boolean): boolean {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!on) { setAsking(false); return; }
    let alive = true;
    const pass = (): void => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/decisions", { credentials: "same-origin", cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<unknown>) : undefined))
        .then((body) => {
          const pending = (body as { pending?: unknown } | undefined)?.pending;
          if (alive && body !== undefined) setAsking(Array.isArray(pending) && pending.length > 0);
        })
        // silent: a read: no answer keeps what the chat shows; the next pass asks again
        .catch(() => undefined);
    };
    pass();
    const timer = window.setInterval(pass, 3000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [on]);
  return asking;
}
