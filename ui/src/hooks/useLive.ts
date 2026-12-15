// Connects the screen to the server: one fetch for the first picture, then the SSE stream.
import { useEffect, useReducer } from "react";
import { parseSitrep } from "../lib/api.ts";
import { parseDecisions } from "../lib/decisions.ts";
import { INITIAL, reduce } from "../lib/stream.ts";
import type { LiveState } from "../lib/stream.ts";

export function useLive(): LiveState {
  const [state, dispatch] = useReducer(reduce, INITIAL);
  useEffect(() => {
    let alive = true;
    fetch("/api/sitrep", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 401) return dispatch({ type: "denied" });
        const sitrep = res.ok ? parseSitrep(await res.text()) : undefined;
        if (sitrep && alive) dispatch({ type: "snapshot", sitrep, at: Date.now() });
      })
      .catch(() => undefined);
    const source = new EventSource("/api/stream");
    source.onopen = () => dispatch({ type: "open" });
    source.addEventListener("sitrep", (e: MessageEvent<string>) => {
      const sitrep = parseSitrep(e.data);
      if (sitrep) dispatch({ type: "message", id: Number(e.lastEventId), sitrep, at: Date.now() });
    });
    source.addEventListener("decisions", (e: MessageEvent<string>) => {
      const decisions = parseDecisions(e.data);
      if (decisions) dispatch({ type: "decisions", decisions });
    });
    source.onerror = () => dispatch({ type: "error", at: Date.now() });
    return () => {
      alive = false;
      source.close();
    };
  }, []);
  return state;
}
