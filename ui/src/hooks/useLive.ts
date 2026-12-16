// Connects the screen to the server: one fetch for the first picture, then the SSE stream.
import { useEffect, useReducer } from "react";
import { parseSitrep } from "../lib/api.ts";
import { parseDecisions } from "../lib/decisions.ts";
import { keepOpen } from "../lib/reopen.ts";
import { INITIAL, reduce } from "../lib/stream.ts";
import type { LiveState } from "../lib/stream.ts";

const PROBE_MS = 30_000;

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
    const connect = () => {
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
      return source;
    };
    // P2-121: a cookie the server refuses (a rotated token, an expired cookie) is told in words, and the stream stops.
    const probe = () => {
      fetch("/api/halt", { credentials: "same-origin", cache: "no-store" })
        .then((res) => {
          if (res.status === 401 && alive) {
            stop();
            dispatch({ type: "denied" });
          }
        })
        .catch(() => undefined);
    };
    const stop = keepOpen(connect, () => {
      dispatch({ type: "error", at: Date.now() });
      probe();
    });
    const timer = setInterval(probe, PROBE_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      stop();
    };
  }, []);
  return state;
}
