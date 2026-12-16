// Keeps the live stream open (P6-092): opens it, notices that it is gone, and tries again at the pace of link.ts. The
// browser's own retry is not used: it counts nothing and gives up for good after an answer that is not 200 (P6-018).
// Everything from outside (the stream, the question to the server, the clock) comes in, so a test can drive it.
import { down, nextLink, START, waitMs } from "./link.ts";
import type { Cause, Failure, Link, LinkEvent } from "./link.ts";

export interface Source {
  onopen: ((e: Event) => unknown) | null;
  onerror: ((e: Event) => unknown) | null;
  close(): void;
}
export interface Hooks { alive(): void; beat(): void; replaced(): void; bye(): void }
export type Answer = "ok" | "denied" | Failure;

export interface ReconnectDeps {
  /** Open the stream; `alive` must be called for each message, `beat` for each beat of the server, `bye` for its goodbye, and `replaced` when the
   *  server ends it for a newer page of the same phone (P6-120). */
  open(hooks: Hooks): Source;
  /** Ask the server one small question. Never throws. */
  ask(): Promise<Answer>;
  /** Why it was away; asked once after a loss. Never throws. */
  cause(lostAt: number): Promise<Cause>;
  onLink(s: Link, e: LinkEvent): void;
  now?(): number;
  random?(): number;
}

/** The server beats every 25 s: two missed beats mean the connection is gone, even when the browser does not say so. */
export const SILENT_MS = 55_000;
const SETTLE_MS = 6000;
/** A try the human asked for lasts at least this long on screen, or a fast refusal looks like a dead button. */
const SEEN_MS = 500;

export interface Reconnect {
  /** Retry, or the PC, the page or the network came back: try now. Does nothing while the connection is good. A page that
   *  waits for another one moves only for Retry or `wake`, or hidden pages would take the stream from each other. */
  again(byHuman?: boolean): void;
  /** The page is looked at: a waiting page takes its turn again, any other page does as `again`. */
  wake(): void;
  /** Ask whether the sign-in still holds, and whether the server went silent. */
  check(): void;
  stop(): void;
}

export function reconnect(deps: ReconnectDeps): Reconnect {
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;
  let link = START;
  let source: Source | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let lostAt = 0;
  let heard = 0;
  let beats = false;
  let turn = 0; // a newer try, or the end, makes the answers of an older one worthless

  const tell = (e: LinkEvent): void => {
    link = nextLink(link, e);
    deps.onLink(link, e);
  };
  const end = (): void => {
    stopped = true;
    turn++;
    clearTimeout(timer);
    clearTimeout(settle);
    close();
  };
  const close = (): void => {
    if (source === undefined) return;
    source.onopen = source.onerror = null;
    source.close();
    source = undefined;
  };
  const denied = (): void => {
    end();
    tell({ type: "denied" });
  };
  const failed = (failure: Failure): void => {
    close();
    if (lostAt === 0 && !(link.phase === "parked" && failure === "busy")) lostAt = now();
    tell({ type: "failed", at: now(), failure });
    timer = setTimeout(() => void attempt(), waitMs(link, random(), failure === "busy"));
  };
  const lost = (type: "lost" | "stopped" = "lost"): void => {
    close();
    clearTimeout(settle);
    lostAt = now();
    tell({ type, at: lostAt });
    timer = setTimeout(() => void attempt(), waitMs(link, random()));
  };

  const park = (): void => {
    turn++;
    clearTimeout(timer);
    clearTimeout(settle);
    close();
    lostAt = 0; // not a loss: coming back needs no cause and no "connected again"
    tell({ type: "parked" });
  };

  const attempt = async (byHuman = false): Promise<void> => {
    clearTimeout(timer);
    const mine = ++turn;
    tell({ type: "try" });
    const [answer] = await Promise.all([deps.ask(), byHuman ? new Promise((r) => setTimeout(r, SEEN_MS)) : undefined]);
    if (stopped || mine !== turn) return;
    if (answer === "denied") return denied();
    if (answer !== "ok") return failed(answer);
    close();
    beats = false;
    const opened = deps.open({ alive: () => void (heard = now()), beat: () => void (beats = true), replaced: () => { if (source === opened) park(); }, bye: () => void (source === opened && lost("stopped")) });
    source = opened;
    let up = false;
    opened.onopen = () => {
      if (up) return;
      up = true;
      heard = now();
      const since = lostAt;
      lostAt = 0;
      if (since === 0) return tell({ type: "open", cause: "unknown" });
      void deps.cause(since).then((cause) => {
        if (stopped || source !== opened) return;
        tell({ type: "open", cause });
        settle = setTimeout(() => tell({ type: "settled" }), SETTLE_MS);
      });
    };
    // ZenArch answered a moment ago: a stream refused to a waiting page is the phone's limit (EventSource hides the 429), not a loss.
    opened.onerror = () => (up && !down(link) ? lost() : failed(link.phase === "parked" ? "busy" : "silent"));
  };
  void attempt();

  const resume = (byHuman: boolean): void => {
    if (link.trying && !byHuman) return; // a press always starts a new try: a button must never look dead
    tell({ type: "again", at: now(), byHuman });
    void attempt(byHuman);
  };

  return {
    again(byHuman = false) {
      if (stopped) return;
      if (link.phase === "parked" ? byHuman : down(link)) return resume(byHuman);
      this.check();
    },
    wake() {
      if (!stopped && link.phase === "parked") resume(false);
      else this.again();
    },
    check() {
      if (stopped || down(link) || source === undefined) return;
      if (beats && now() - heard > SILENT_MS) return lost();
      const mine = turn;
      void deps.ask().then((answer) => {
        if (!stopped && mine === turn && answer === "denied") denied();
      });
    },
    stop: end,
  };
}
