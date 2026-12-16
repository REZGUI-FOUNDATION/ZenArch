// The state of the connection to ZenArch (P6-092, docs/design/P6-090-self-repair.md, part 1), as a pure machine: live,
// lost with its tries counted, repairing, repaired with the cause, needs you. A refused sign-in (P2-121) is not a lost
// connection: it ends the tries and has its own words. Nor is a page that waits because another page of the same phone is
// live (P6-120): it makes no tries, and goes on when the human looks at it. Times are the client's clock in ms. No DOM, no timer here.

export type Phase = "connecting" | "live" | "lost" | "repairing" | "repaired" | "needs" | "denied" | "parked";
/** Why ZenArch was started again, from GET /api/guardian (P6-093); "stopped" when it had said goodbye; or "unknown". */
export type Cause = "crashed" | "no-heartbeat" | "start-failed" | "stopped" | "unknown";
/** silent: nobody answers. safe: the safe page answers (P6-094). busy: ZenArch answers "wait", as to a phone that asked too often. */
export type Failure = "silent" | "safe" | "busy";

export interface Link {
  phase: Phase;
  /** Failed tries since the loss, or since the human asked again. */
  tries: number;
  /** A try runs now. */
  trying: boolean;
  /** The human asked for the try that runs now: the button shows it. */
  asked?: boolean;
  /** When this round of tries began. */
  since?: number;
  /** Only when repaired. */
  cause?: Cause;
  /** Only when the human is needed. stopped: ZenArch said goodbye, so nothing is wrong (P6-111). */
  why?: "silent" | "safe" | "stopped";
}

export type LinkEvent =
  | { type: "open"; cause: Cause }
  | { type: "lost"; at: number }
  /** The server said that the human stops it. */
  | { type: "stopped"; at: number }
  | { type: "try" }
  | { type: "failed"; at: number; failure: Failure }
  /** The human pressed Retry, or the PC, the page or the network came back. */
  | { type: "again"; at: number; byHuman?: boolean }
  /** "Connected again" was shown long enough. */
  | { type: "settled" }
  /** The server ended this stream for a newer page of the same phone. */
  | { type: "parked" }
  | { type: "denied" };

export const START: Link = { phase: "connecting", tries: 0, trying: false };
export const TRIES = 3;
const WAITS = [1000, 2000, 4000] as const;
const REPAIR_WAIT = 5000;
const BUSY_WAIT = 10_000;
/** This long with no answer, and the human is asked. */
export const HUMAN_MS = 60_000;

export function nextLink(s: Link, e: LinkEvent): Link {
  if (s.phase === "denied") return s; // only a new page, signed in, ends it
  switch (e.type) {
    case "denied":
      return { phase: "denied", tries: 0, trying: false };
    case "open":
      return s.phase === "connecting" || s.phase === "live" || s.phase === "parked" ? { phase: "live", tries: 0, trying: false } : { phase: "repaired", tries: 0, trying: false, cause: s.why === "stopped" ? "stopped" : e.cause };
    case "parked":
      return { phase: "parked", tries: 0, trying: false };
    case "settled":
      return s.phase === "repaired" ? { phase: "live", tries: 0, trying: false } : s;
    case "lost":
      return down(s) ? s : { phase: "lost", tries: 0, trying: false, since: e.at };
    case "stopped":
      return { phase: "needs", tries: 0, trying: false, why: "stopped", since: e.at };
    case "again":
      if (s.phase === "parked") return { ...s, ...(e.byHuman === true ? { asked: true } : {}) };
      if (s.why === "stopped") return { ...s, since: e.at, ...(e.byHuman === true ? { asked: true } : {}) };
      return down(s) ? { phase: "lost", tries: 0, trying: s.trying, since: e.at, ...(e.byHuman === true ? { asked: true } : {}) } : s;
    case "try":
      return { ...s, trying: true };
    case "failed": {
      if (e.failure === "safe") return { phase: "needs", tries: s.tries, trying: false, why: "safe", since: s.since ?? e.at };
      // The pages of one phone share its limit: a waiting page that is told "wait" goes on waiting, it lost nothing.
      if (e.failure === "busy" && s.phase === "parked") return { ...s, trying: false, asked: false };
      if (e.failure === "busy") return { ...s, phase: down(s) ? s.phase : "lost", trying: false, asked: false, since: s.since ?? e.at };
      if (s.why === "stopped") return { ...s, trying: false, asked: false }; // still stopped: nothing to count
      const since = s.since ?? e.at;
      const tries = s.tries + 1;
      const base = { tries, trying: false, since };
      if (e.at - since >= HUMAN_MS) return { ...base, phase: "needs", why: "silent" };
      return { ...base, phase: tries < TRIES ? "lost" : "repairing" };
    }
  }
}

/** True while there is no connection to work with. */
export const down = (s: Link): boolean => s.phase === "lost" || s.phase === "repairing" || s.phase === "needs";

/** The number in "try 2 of 3": the try that runs or comes next. */
export const tryNumber = (s: Link): number => Math.min(s.tries + 1, TRIES);

/** The wait before the next try: 1, 2, 4 s, then every 5 s, each up to a third longer so many pages never ask together. `random` is 0 to 1. */
export function waitMs(s: Link, random: number, busy = false): number {
  const base = busy ? BUSY_WAIT : s.phase === "lost" ? (WAITS[s.tries] ?? REPAIR_WAIT) : REPAIR_WAIT;
  return Math.round(base * (1 + random / 3));
}

/** The cause in the answer of GET /api/guardian, when that start came after the loss. Pure. */
export function causeOf(v: unknown, lostAt: number): Cause {
  const last = (v as { last?: { at?: unknown; cause?: unknown } | null } | null)?.last;
  const at = typeof last?.at === "string" ? Date.parse(last.at) : Number.NaN;
  const cause = last?.cause;
  return at >= lostAt && (cause === "crashed" || cause === "no-heartbeat" || cause === "start-failed") ? cause : "unknown";
}
