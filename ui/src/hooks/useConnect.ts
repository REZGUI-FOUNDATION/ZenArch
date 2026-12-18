// The state of the connect screen (P6-134): look for gateways on opening, choose the best one, connect it and follow the steps
// as the server sends them. The key passes through `go` once and is never put in state.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { connectCall, detect, startApp } from "../lib/connect-call.ts";
import { fetchPlan } from "../lib/connect-claude.ts";
import { checkHeadless, fetchHeadless } from "../lib/claude-headless.ts";
import { getAssistant } from "../lib/assistant.ts";
import { chooseTile, claudeOf, currentOf, localTiles } from "../lib/connect-screen.ts";
import type { Aim, ClaudeState, Current, Found, Install, Tile } from "../lib/connect-screen.ts";
import { reduceRun, start } from "../lib/connect-steps.ts";
import type { Plan } from "../lib/connect-claude.ts";
import type { Arrived, Run } from "../lib/connect-steps.ts";
import type { Lang } from "../lib/i18n.ts";
import { detectStream, stillLooking } from "../lib/detect-stream.ts";
import type { Place } from "../lib/detect-stream.ts";

/** How long the three dots stay lit before the cockpit opens. */
const LANDING_MS = 450;
/** The tile is chosen with what is known by then, even if a slow gateway has not answered (P6-163: tiles in under 3 s). */
const DECIDE_MS = 2500;

export interface Aimed { name: string; aim?: Aim; endpoint?: string }

export interface Connect {
  /** This gateway tile still waits for its own answer (P6-163). */
  looking: (id: string) => boolean;
  rows: Found[] | undefined;
  /** An installed app that is being started, and how it went (the server waits for its port). */
  starting: { id: string; state: "working" | "slow" | "failed" } | undefined;
  /** "Start it": the server starts the installed app, then the page looks again. */
  startIt: (id: string) => void;
  tiles: Tile[];
  claude: ClaudeState;
  plan: Plan | undefined;
  seeking: boolean;
  chosen: string;
  choose: (id: string) => void;
  /** Look again. `keep`: the tile that stays chosen when it answers (after "Start it", so the screen goes on to its key step). */
  search: (keep?: string) => void;
  run: Run | undefined;
  aimed: Aimed | undefined;
  go: (to: Aimed, key?: string, keyFrom?: string) => void;
  /** Back to the choice, stopping what runs. */
  back: () => void;
  /** The steps ended well and the dots are lit: the cockpit opens in a moment. */
  landing: boolean;
  setClaude: (c: ClaudeState) => void;
  /** The one check of headless Claude, run by Start on the Claude tile (never on a timer). */
  claudeRun: { state: "working" } | { state: "failed"; code: string; error: string } | undefined;
  checkClaude: (onReady: (thread: string) => void) => void;
  /** Who answers the chat now, read with the Claude state; the screen keeps it chosen while it can answer. */
  current: Current;
}

/** `assistant` is the browser's assistant choice (prefs), undefined before the first one. */
export function useConnect(lang: Lang, onArrived: (a: Arrived, name: string) => void, assistant?: string): Connect {
  const [rows, setRows] = useState<Found[]>();
  const [installs, setInstalls] = useState<Record<string, Install>>({});
  const [starting, setStarting] = useState<Connect["starting"]>();
  const [claude, setClaude] = useState<ClaudeState>("seek");
  const [current, setCurrent] = useState<Current>();
  const [plan, setPlan] = useState<Plan>();
  const [seeking, setSeeking] = useState(true);
  const [chosen, setChosen] = useState("");
  const [run, setRun] = useState<Run>();
  const [aimed, setAimed] = useState<Aimed>();
  const [landing, setLanding] = useState(false);
  const abort = useRef<AbortController>(undefined);
  const looking = useRef<AbortController>(undefined);
  const touched = useRef(false);
  const [places, setPlaces] = useState<Place[]>();
  const [detected, setDetected] = useState(false);
  const turn = useRef(0);
  const latest = useRef({ lang, onArrived, assistant });
  latest.current = { lang, onArrived, assistant };
  const tiles = useMemo(() => localTiles(rows, installs), [rows, installs]);

  // P6-163: each part fills as soon as its own answer comes (the Claude tile, then each gateway tile), instead of all of them
  // waiting for the slowest gateway. The choice is made once: when every place answered, or after DECIDE_MS with what is known.
  const search = useCallback((keep?: string) => {
    const mine = ++turn.current;
    abort.current?.abort();
    looking.current?.abort();
    const ac = new AbortController();
    looking.current = ac;
    setRun(undefined);
    setLanding(false);
    setSeeking(true);
    setRows([]);
    setPlaces(undefined);
    setDetected(false);
    setClaude("seek");
    touched.current = false;
    let rowsNow: Found[] = [];
    let installsNow: Record<string, Install> = {};
    let claudeNow: ClaudeState | undefined;
    let currentNow: Current;
    let whole = false;
    let decided = false;
    const decide = (late = false): void => {
      if (mine !== turn.current || decided || claudeNow === undefined || !(whole || late)) return;
      decided = true;
      if (!touched.current) setChosen(chooseTile(localTiles(rowsNow, installsNow), claudeNow, keep, currentNow));
      setSeeking(false);
    };
    const timer = window.setTimeout(() => decide(true), DECIDE_MS);
    ac.signal.addEventListener("abort", () => window.clearTimeout(timer));
    void Promise.all([fetchPlan(), fetchHeadless(), getAssistant()]).then(([plan, headless, saved]) => {
      if (mine !== turn.current) return;
      currentNow = currentOf(latest.current.assistant, saved.ok ? { enabled: saved.value.local.enabled, active: saved.value.active } : undefined);
      setCurrent(currentNow);
      claudeNow = claudeOf(plan, headless);
      setClaude(claudeNow);
      setPlan(plan);
      decide();
    });
    const finish = (): void => { whole = true; setDetected(true); decide(); };
    void detectStream((p) => {
      if (mine !== turn.current) return;
      if (p.kind === "installs") { installsNow = p.installs; setInstalls(p.installs); }
      else if (p.kind === "expect") setPlaces(p.places);
      else if (p.kind === "row") { rowsNow = [...rowsNow, p.row]; setRows(rowsNow); }
    }, ac.signal).then((ok) => {
      if (mine !== turn.current || ac.signal.aborted) return;
      if (ok) return finish();
      // An older server or a broken stream: the one-shot look, as before.
      void detect().then((found) => {
        if (mine !== turn.current) return;
        rowsNow = found?.rows ?? [];
        installsNow = found?.installs ?? {};
        setRows(rowsNow);
        setInstalls(installsNow);
        finish();
      });
    });
  }, []);

  useEffect(() => {
    search();
    return () => { turn.current++; abort.current?.abort(); looking.current?.abort(); };
  }, [search]);

  const go = useCallback((to: Aimed, key?: string, keyFrom?: string) => {
    abort.current?.abort();
    const mine = new AbortController();
    abort.current = mine;
    let now = start(key !== undefined && key !== "");
    setAimed(to);
    setRun(now);
    void connectCall({ ...(to.aim === undefined ? {} : { aim: to.aim }), ...(to.endpoint === undefined ? {} : { endpoint: to.endpoint }), ...(key === undefined ? {} : { key }), ...(keyFrom === undefined ? {} : { keyFrom }), lang: latest.current.lang }, (line) => {
      now = reduceRun(now, line);
      setRun(now);
    }, mine.signal).then((asked) => {
      if (mine.signal.aborted) return;
      if (now.arrived !== undefined) {
        const arrived = now.arrived;
        setLanding(true);
        window.setTimeout(() => { if (!mine.signal.aborted) latest.current.onArrived(arrived, to.name); }, LANDING_MS);
      } else if (now.fail === undefined) {
        setRun({ ...now, fail: { step: "reach", code: asked ? "error" : "offline" } });
      }
    });
  }, []);

  const startIt = useCallback((id: string) => {
    setStarting({ id, state: "working" });
    void startApp(id).then((r) => {
      if (r === "up") { setStarting(undefined); search(id); } else setStarting({ id, state: r });
    });
  }, [search]);

  const back = useCallback(() => { abort.current?.abort(); setRun(undefined); setLanding(false); }, []);
  const [claudeRun, setClaudeRun] = useState<Connect["claudeRun"]>();
  const checkClaude = useCallback((onReady: (thread: string) => void) => {
    setClaudeRun({ state: "working" });
    void checkHeadless(latest.current.lang).then((r) => {
      if (r.ok) { setClaudeRun(undefined); setClaude("headless"); onReady(r.thread); }
      else { setClaudeRun({ state: "failed", code: r.code, error: r.error }); setClaude(r.code === "claude-signin" ? "signin" : r.code === "claude-missing" ? "none" : "check"); }
    });
  }, []);
  // A tile the person picked while the others still answered stays picked.
  const choose = useCallback((id: string) => { touched.current = true; setChosen(id); }, []);
  const tileLooking = useCallback((id: string) => stillLooking(id, places, rows ?? [], detected), [places, rows, detected]);
  return { looking: tileLooking, rows, starting, startIt, tiles, claude, plan, seeking, chosen, choose, search, run, aimed, go, back, landing, setClaude, claudeRun, checkClaude, current };
}
