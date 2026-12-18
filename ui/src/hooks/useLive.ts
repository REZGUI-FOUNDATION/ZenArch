// Connects the screen to the server: one fetch for the first picture, then the SSE stream, opened again by
// lib/reconnect.ts whenever it is lost (P6-092).
import { PLANS_EVENT } from "../lib/plan-board.ts";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { parseSitrep } from "../lib/api.ts";
import { parseControl, parseControlText } from "../lib/control.ts";
import type { Control } from "../lib/control.ts";
import { parseDecisions } from "../lib/decisions.ts";
import { parseHealth } from "../lib/health.ts";
import type { Health } from "../lib/health.ts";
import { parseWatchView } from "../lib/gateway-view.ts";
import type { WatchView } from "../lib/gateway-view.ts";
import { parseProblems, parseProblemsText } from "../lib/problems.ts";
import type { Problem } from "../lib/problems.ts";
import { causeOf, START } from "../lib/link.ts";
import type { Cause, Link } from "../lib/link.ts";
import { reconnect } from "../lib/reconnect.ts";
import type { Answer, Reconnect } from "../lib/reconnect.ts";
import { INITIAL, reduce } from "../lib/stream.ts";
import type { LiveState } from "../lib/stream.ts";

const CHECK_MS = 30_000;
/** A stream that opens faster than this shows its state with no "not known" before it. */
const STILL_MS = 500;
/** The page looks at its own clock this often; a gap far longer than that means the PC slept. */
const TICK_MS = 5000;
const get = (url: string, ms: number) => fetch(url, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(ms) });

/** The question of reconnect.ts. Its answer carries the stop state: the only other source while the stream is down (P6-123). */
async function ask(read: (c: Control) => void): Promise<Answer> {
  let control: Control = {};
  try {
    const res = await get("/api/halt", 5000);
    // silent: a body that cannot be read is judged by the HTTP status just after
    if (res.ok) control = parseControl(await res.json().catch(() => undefined));
    if (res.status === 401) return "denied";
    if (res.status === 429) return "busy";
    if (res.status === 503) return ((await res.json()) as { safeMode?: unknown }).safeMode === true ? "safe" : "silent";
    return "ok"; // any other answer is ZenArch: the stream says the rest
  } catch {
    return "silent";
  } finally {
    read(control);
  }
}

async function cause(lostAt: number): Promise<Cause> {
  try {
    const res = await get("/api/guardian", 1500);
    return res.ok ? causeOf(await res.json(), lostAt) : "unknown";
  } catch {
    return "unknown";
  }
}

export interface Live extends LiveState {
  link: Link;
  /** Try now. */
  retry(): void;
  /** The health the server gave with the answer to a click: shown at once, before the stream brings it. */
  onHealth(h: Partial<Health>): void;
  /** The server's answer to the stop button or the mode switch. */
  answered(control: Control): void;
  /** The watch of the active local gateway, from the `gateway` event (P6-132). Undefined until the stream sent one. */
  gateway: WatchView | undefined;
  /** The open problems: the first read, then the live `problem` event (P6-141). */
  problems: Problem[];
  /** Read them again, or take the list that an answer gave. */
  onProblems(list?: Problem[]): void;
}

export function useLive(): Live {
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const [link, setLink] = useState<Link>(START);
  const [gateway, setGateway] = useState<WatchView>();
  const [problems, setProblems] = useState<Problem[]>([]);
  const line = useRef<Reconnect>(undefined);
  useEffect(() => {
    let alive = true;
    let parked = false;
    const read = () => ask((control) => { if (alive) dispatch({ type: "read", control }); });
    const still = setTimeout(() => dispatch({ type: "still" }), STILL_MS);
    fetch("/api/sitrep", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        const sitrep = res.ok ? parseSitrep(await res.text()) : undefined;
        if (sitrep && alive) dispatch({ type: "snapshot", sitrep, at: Date.now() });
      })
      // silent: the stream sends the first picture too, and the link card says when the PC does not answer
      .catch(() => undefined);
    fetch("/api/problems", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        const list = res.ok ? parseProblems(await res.json()) : undefined;
        if (list && alive) setProblems(list);
      })
      // silent: a list that cannot be read now comes with the next `problem` event; a stream that is down says so by itself
      .catch(() => undefined);
    const l = reconnect({
      ask: read,
      cause,
      open({ alive: heard, beat, replaced, bye }) {
        const source = new EventSource("/api/stream");
        const on = (name: string, fn: (e: MessageEvent<string>) => void) => source.addEventListener(name, (e: MessageEvent<string>) => { heard(); fn(e); });
        source.addEventListener("open", () => dispatch({ type: "open" }));
        on("ping", beat);
        on("replaced", replaced); // too many live pages on this phone: this one, the oldest, waits
        on("state", (e) => dispatch({ type: "control", control: parseControlText(e.data) }));
        on("bye", bye);
        on("sitrep", (e) => {
          const sitrep = parseSitrep(e.data);
          if (sitrep) dispatch({ type: "message", id: Number(e.lastEventId), sitrep, at: Date.now() });
        });
        on("decisions", (e) => {
          const decisions = parseDecisions(e.data);
          if (decisions) dispatch({ type: "decisions", decisions });
        });
        on("health", (e) => {
          const health = parseHealth(e.data);
          if (health) dispatch({ type: "health", health });
        });
        on("gateway", (e) => {
          // silent: a broken gateway event is skipped; the next one replaces it
          try { const view = parseWatchView(JSON.parse(e.data)); if (view) setGateway(view); } catch { /* skipped */ }
        });
        // P7-095: the plans of the PC page go to the plan board (it listens to this window event); a phone never gets one
        on("plan", (e) => { window.dispatchEvent(new CustomEvent(PLANS_EVENT, { detail: e.data })); });
        on("problem", (e) => {
          const list = parseProblemsText(e.data);
          if (list) setProblems(list);
        });
        return source;
      },
      onLink(next, e) {
        setLink(next);
        parked = next.phase === "parked";
        if (e.type === "lost" || e.type === "stopped" || e.type === "failed" || e.type === "parked") dispatch({ type: "error", at: Date.now() });
        else if (e.type === "denied") dispatch({ type: "denied" });
        if (e.type === "parked") void read();
      },
    });
    line.current = l;
    const back = () => { if (document.visibilityState === "visible") l.wake(); };
    const online = () => l.again();
    let seen = Date.now();
    const tick = setInterval(() => {
      const slept = Date.now() - seen > 4 * TICK_MS;
      seen = Date.now();
      if (slept) back();
    }, TICK_MS);
    // A waiting page has no stream and makes no tries: this slow read is all it knows of the stop, and only while it is seen.
    const check = setInterval(() => { if (parked && document.visibilityState === "visible") void read(); else l.check(); }, CHECK_MS);
    document.addEventListener("visibilitychange", back);
    addEventListener("pageshow", back);
    addEventListener("online", online);
    return () => {
      alive = false;
      clearTimeout(still);
      clearInterval(tick);
      clearInterval(check);
      document.removeEventListener("visibilitychange", back);
      removeEventListener("pageshow", back);
      removeEventListener("online", online);
      l.stop();
    };
  }, []);
  const retry = useCallback(() => line.current?.again(true), []);
  const onHealth = useCallback((health: Partial<Health>) => dispatch({ type: "health", health }), []);
  const answered = useCallback((control: Control) => dispatch({ type: "answer", control }), []);
  const onProblems = useCallback((list?: Problem[]) => {
    if (list) return setProblems(list);
    fetch("/api/problems", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => (res.ok ? parseProblems(await res.json()) : undefined))
      .then((next) => { if (next) setProblems(next); })
      // silent: the list stays as it was; the live stream brings the next change
      .catch(() => undefined);
  }, []);
  return { ...state, link, retry, onHealth, answered, gateway, problems, onProblems };
}
