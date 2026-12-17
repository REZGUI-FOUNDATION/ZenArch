// The stop budgets (task P4-041, design docs/design/P4-006-budgets-secret-check.md). The hooks cannot fold the
// journal on every call, so the server does it every few seconds: it counts each session (budget-counters.ts),
// checks the human's rules (budgets.ts) and writes the sessions that are over a `stop` budget to
// <home>/control/budget-stops.json. The policy hooks read that one small file and the engine denies the
// session's next request with the reason. Each new stop is one audit entry `budget.stop`. ZenArch never kills a
// process, and a budget only adds a refusal: it can never allow what the engine denies.
//
// The fold is incremental: one watcher keeps the sums in memory and reads only the bytes added to today's and
// yesterday's day files since the last tick, with the byte cursor of the Claude Code adapter (a torn last line
// waits for the next tick). A new day, a file that shrank or was replaced starts the fold again. With no stop
// rule it reads no journal at all. The document carries its time: the hooks ignore one older than 24 hours
// (policy-settings.mjs), so a stop never outlives its reason when the server is off.
import { existsSync, statSync } from "node:fs";

import { readNew } from "../adapters/claude-code/cursor.ts";
import type { Cursor } from "../adapters/claude-code/cursor.ts";
import { CounterFold } from "./budget-counters.ts";
import { readBudgets } from "./budget-store.ts";
import { describeHit, overBudget } from "./budgets.ts";
import { DamagedDocument, readDoc, writeDoc } from "./control.ts";
import { utcDay } from "./journal.ts";
import { resolveInside } from "./paths.ts";

export const STOPS_DOC = "budget-stops";
/** The file the hooks read stays under this many bytes: at most MAX_STOPS entries of MAX_REASON characters. */
export const MAX_STOPS = 100;
export const MAX_REASON = 200;
/** An unchanged document is written again after this long, so the hooks see that the server is alive. */
export const REFRESH_MS = 60 * 60_000;
const TICK_MS = 10_000;
const HOOK_LINE = '"type":"hook.';

export type StopAudit = (entry: { action: string; target?: string; detail?: unknown }) => void;
export interface Stops { [agent: string]: string }
interface DayState { cursor: Cursor; ino: number }

function previous(home: string): { stops: Stops; at: number } {
  const raw = readDoc(home, STOPS_DOC) as { v?: unknown; at?: unknown; stops?: unknown } | undefined;
  if (raw?.v !== 1 || typeof raw.stops !== "object" || raw.stops === null) return { stops: {}, at: 0 };
  const stops = Object.fromEntries(Object.entries(raw.stops).filter((e): e is [string, string] => typeof e[1] === "string"));
  return { stops, at: typeof raw.at === "string" ? Date.parse(raw.at) || 0 : 0 };
}

/** Counts the sessions from the journal, adding only what was appended since the last refresh. */
export class BudgetStopWatcher {
  readonly #home: string;
  #fold = new CounterFold();
  #days = new Map<string, DayState>();
  #last: { stops: Stops; at: number } | undefined;
  /** How many journal lines the last refresh read (for tests and the speed check). */
  lastLines = 0;

  constructor(home: string) {
    this.#home = home;
  }

  #reset(): void {
    this.#fold = new CounterFold();
    this.#days = new Map();
  }

  /** Read what was added to the day files; start again when the days changed or a file shrank or was replaced. */
  #read(now: Date): void {
    const days = [utcDay(new Date(now.getTime() - 86_400_000)), utcDay(now)];
    if ([...this.#days.keys()].some((d) => !days.includes(d))) this.#reset();
    const files = days.map((day) => ({ day, file: resolveInside(this.#home, `events/${day}.jsonl`) }));
    const seen = new Map<string, { ino: number; size: number }>();
    for (const { day, file } of files) {
      try {
        const st = statSync(file);
        seen.set(day, { ino: st.ino, size: st.size });
      } catch {
        // silent: no file for that day yet
      }
    }
    // A file that was replaced (another inode) or shrank is not the one the cursor knew: start again from the top.
    if ([...this.#days].some(([day, s]) => {
      const now = seen.get(day);
      return now === undefined || now.ino !== s.ino || now.size < s.cursor.offset;
    })) this.#reset();
    for (const { day, file } of files) {
      const here = seen.get(day);
      if (here === undefined) continue;
      const got = readNew(file, this.#days.get(day)?.cursor);
      this.lastLines += got.lines.length;
      for (const line of got.lines) {
        if (!line.text.includes(HOOK_LINE)) continue;
        try {
          const r = JSON.parse(line.text) as { type?: unknown; ts?: unknown; data?: unknown };
          if (typeof r.type === "string" && typeof r.ts === "string") this.#fold.add({ type: r.type, ts: r.ts, data: r.data });
        } catch {
          // silent: a damaged line counts for nothing, as in the journal reader
        }
      }
      this.#days.set(day, { cursor: got.cursor, ino: here.ino });
    }
  }

  /**
   * Recompute the stops, write the document when it changed (or is an hour old) and audit each new stop once.
   * `fiveHourPct` is the shared 5-hour limit, when the status line reports it. Returns the stops.
   */
  refresh(now: Date, audit: StopAudit, fiveHourPct?: number): Stops {
    const rules = readBudgets(this.#home).filter((r) => r.action === "stop");
    this.lastLines = 0;
    const before = (this.#last ??= previous(this.#home));
    const next: Stops = {};
    if (rules.length > 0) {
      this.#read(now);
      for (const [session, counters] of this.#fold.counters(now)) {
        if (Object.keys(next).length >= MAX_STOPS) break;
        const values = fiveHourPct === undefined ? counters.values : { ...counters.values, "limit-5h-percent": fiveHourPct };
        const hit = overBudget(rules, { ...counters, agent: `session:${session}`, values }).stop[0];
        if (hit !== undefined) next[`session:${session}`] = `budget reached: ${describeHit(hit)}`.slice(0, MAX_REASON);
      }
    } else {
      this.#reset();
    }
    const changed = JSON.stringify(next) !== JSON.stringify(before.stops);
    const old = Object.keys(next).length > 0 && now.getTime() - before.at >= REFRESH_MS;
    // A repair moved a damaged file aside (P6-098): the stops still hold, so they are written again at once.
    const gone = Object.keys(next).length > 0 && !existsSync(resolveInside(this.#home, `control/${STOPS_DOC}.json`));
    if (changed || old || gone) {
      writeDoc(this.#home, STOPS_DOC, { v: 1, at: now.toISOString(), stops: next } as { v: number });
      this.#last = { stops: next, at: now.getTime() };
    }
    for (const [agent, reason] of Object.entries(next)) if (before.stops[agent] === undefined) audit({ action: "budget.stop", target: agent, detail: { reason } });
    return next;
  }
}

/** One refresh with a new watcher: reads today's and yesterday's journal whole. For tests and one-off use. */
export function refreshBudgetStops(home: string, now: Date, audit: StopAudit, fiveHourPct?: number): Stops {
  return new BudgetStopWatcher(home).refresh(now, audit, fiveHourPct);
}

/** Refresh now and every few seconds with one watcher. A failure never stops the server. */
export function startBudgetStops(home: string, audit: StopAudit, fiveHourPct: () => number | undefined = () => undefined, everyMs: number = TICK_MS): { stop(): void } {
  const watcher = new BudgetStopWatcher(home);
  let told = false;
  const run = (): void => {
    try {
      watcher.refresh(new Date(), audit, fiveHourPct());
      told = false;
    } catch (e) {
      // The next tick tries again; a damaged rules file leaves the last stops as they were. Budgets stop nobody
      // new meanwhile, so the audit log says it once (P4-064).
      if (!(e instanceof DamagedDocument) || told) return;
      told = true;
      try {
        audit({ action: "budget.check-stopped", target: STOPS_DOC, detail: { reason: e.message } });
      } catch {
        // silent: the audit log itself cannot be written
      }
    }
  };
  run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
