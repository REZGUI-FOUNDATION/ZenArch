// The state of the connect screen (P6-134): look for gateways on opening, choose the best one, connect it and follow the steps
// as the server sends them. The key passes through `go` once and is never put in state.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { connectCall, detect } from "../lib/connect-call.ts";
import { fetchPlan } from "../lib/connect-claude.ts";
import { chooseTile, claudeOf, localTiles } from "../lib/connect-screen.ts";
import type { Aim, ClaudeState, Found, Tile } from "../lib/connect-screen.ts";
import { reduceRun, start } from "../lib/connect-steps.ts";
import type { Plan } from "../lib/connect-claude.ts";
import type { Arrived, Run } from "../lib/connect-steps.ts";
import type { Lang } from "../lib/i18n.ts";

/** How long the three dots stay lit before the cockpit opens. */
const LANDING_MS = 450;

export interface Aimed { name: string; aim?: Aim; endpoint?: string }

export interface Connect {
  rows: Found[] | undefined;
  tiles: Tile[];
  claude: ClaudeState;
  plan: Plan | undefined;
  seeking: boolean;
  chosen: string;
  choose: (id: string) => void;
  search: () => void;
  run: Run | undefined;
  aimed: Aimed | undefined;
  go: (to: Aimed, key?: string) => void;
  /** Back to the choice, stopping what runs. */
  back: () => void;
  /** The steps ended well and the dots are lit: the cockpit opens in a moment. */
  landing: boolean;
  setClaude: (c: ClaudeState) => void;
}

export function useConnect(lang: Lang, onArrived: (a: Arrived, name: string) => void): Connect {
  const [rows, setRows] = useState<Found[]>();
  const [claude, setClaude] = useState<ClaudeState>("seek");
  const [plan, setPlan] = useState<Plan>();
  const [seeking, setSeeking] = useState(true);
  const [chosen, setChosen] = useState("");
  const [run, setRun] = useState<Run>();
  const [aimed, setAimed] = useState<Aimed>();
  const [landing, setLanding] = useState(false);
  const abort = useRef<AbortController>(undefined);
  const turn = useRef(0);
  const latest = useRef({ lang, onArrived });
  latest.current = { lang, onArrived };
  const tiles = useMemo(() => localTiles(rows), [rows]);

  const search = useCallback(() => {
    const mine = ++turn.current;
    abort.current?.abort();
    setRun(undefined);
    setLanding(false);
    setSeeking(true);
    void Promise.all([detect(), fetchPlan()]).then(([found, plan]) => {
      if (mine !== turn.current) return;
      const c = claudeOf(plan);
      setRows(found ?? []);
      setClaude(c);
      setPlan(plan);
      setChosen(chooseTile(localTiles(found ?? []), c));
      setSeeking(false);
    });
  }, []);

  useEffect(() => {
    search();
    return () => { turn.current++; abort.current?.abort(); };
  }, [search]);

  const go = useCallback((to: Aimed, key?: string) => {
    abort.current?.abort();
    const mine = new AbortController();
    abort.current = mine;
    let now = start(key !== undefined && key !== "");
    setAimed(to);
    setRun(now);
    void connectCall({ ...(to.aim === undefined ? {} : { aim: to.aim }), ...(to.endpoint === undefined ? {} : { endpoint: to.endpoint }), ...(key === undefined ? {} : { key }), lang: latest.current.lang }, (line) => {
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

  const back = useCallback(() => { abort.current?.abort(); setRun(undefined); setLanding(false); }, []);
  return { rows, tiles, claude, plan, seeking, chosen, choose: setChosen, search, run, aimed, go, back, landing, setClaude };
}
