// The push watch (task P6-007): while at least one phone opted in, send one empty push when the count of things that
// need the human grows (never twice within a minute). The count is recomputed only when the journal or the control
// state changed, or once a minute; with no opted-in phone the tick does nothing but read the small phones file.
import { alertsFromSitrep } from "../core/attention.ts";
import { countPushable, urgencyOf } from "../core/push-attention.ts";
import type { Counted } from "../core/push-attention.ts";
import { clearProblem, reportProblem } from "../core/problem-log.ts";
import { faultAlerts } from "../core/health-notices.ts";
import { ProblemLog } from "../core/problem-log.ts";
import { readQuiet } from "../core/quiet-hours.ts";
import { pushTargets } from "../core/phones.ts";
import { PushPacer, sendNeedsYouPush } from "../core/push.ts";
import type { Post } from "../core/push.ts";
import { resolveInside } from "../core/paths.ts";
import { fingerprint } from "./sse.ts";
import { currentSitrep } from "./source.ts";

const TICK_MS = 5000;
const RECOUNT_MS = 60_000;

export interface PushWatchOptions {
  everyMs?: number;
  post?: Post;
  /** The count that grows when something needs the human, and the highest level in it. Default: the alerts of the situation
   *  report that their attention level lets notify and the quiet hours let through now (P6-008). */
  count?: (home: string, now: Date) => Counted;
  now?: () => Date;
}

/** The faults too (P6-142): a broken part may push at "important"; the quiet hours route it like any alert. */
export const defaultCount = (home: string, now: Date): Counted => countPushable([...alertsFromSitrep(currentSitrep(home, now, false)), ...faultAlerts(new ProblemLog(home).list())], readQuiet(home), now);

export class PushWatch {
  readonly #home: string;
  readonly #options: PushWatchOptions;
  readonly #pacer = new PushPacer();
  #seen = "";
  #count: Counted = { count: 0 };
  #countedAt = 0;

  constructor(home: string, options: PushWatchOptions = {}) {
    this.#home = home;
    this.#options = options;
  }

  /** One tick. Returns true when a push was sent. */
  async tick(): Promise<boolean> {
    if (pushTargets(this.#home).length === 0) return false;
    const now = (this.#options.now ?? (() => new Date()))();
    const here = `${fingerprint(resolveInside(this.#home, "events"))}#${fingerprint(resolveInside(this.#home, "control"))}#${fingerprint(resolveInside(this.#home, "decisions/pending"))}`;
    if (here !== this.#seen || now.getTime() - this.#countedAt >= RECOUNT_MS) {
      this.#seen = here;
      this.#countedAt = now.getTime();
      this.#count = (this.#options.count ?? defaultCount)(this.#home, now);
    }
    if (!this.#pacer.due(this.#count.count, now.getTime())) return false;
    this.#pacer.sent(this.#count.count, now.getTime());
    await sendNeedsYouPush(this.#home, now, this.#options.post, urgencyOf(this.#count.top));
    return true;
  }
}

/** Run the watch every few seconds. A failure never stops the server. */
export function startPushWatch(home: string, options: PushWatchOptions = {}): { stop(): void } {
  const watch = new PushWatch(home, options);
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    watch.tick().then(() => void clearProblem("ZEN-PUSH-01"), () => void reportProblem("ZEN-PUSH-01")).finally(() => { busy = false; });
  }, options.everyMs ?? TICK_MS);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
