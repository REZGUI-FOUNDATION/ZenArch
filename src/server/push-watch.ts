// The push watch (task P6-007): while at least one phone opted in, send one empty push when the count of things that
// need the human grows (never twice within a minute). The count is recomputed only when the journal or the control
// state changed, or once a minute; with no opted-in phone the tick does nothing but read the small phones file.
import { alertsFromSitrep } from "../core/attention.ts";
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
  /** The count that grows when something needs the human. Default: every alert of the situation report. */
  count?: (home: string, now: Date) => number;
  now?: () => Date;
}

export const defaultCount = (home: string, now: Date): number => alertsFromSitrep(currentSitrep(home, now, false)).length;

export class PushWatch {
  readonly #home: string;
  readonly #options: PushWatchOptions;
  readonly #pacer = new PushPacer();
  #seen = "";
  #count = 0;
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
    if (!this.#pacer.due(this.#count, now.getTime())) return false;
    this.#pacer.sent(this.#count, now.getTime());
    await sendNeedsYouPush(this.#home, now, this.#options.post);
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
    watch.tick().catch(() => undefined).finally(() => { busy = false; });
  }, options.everyMs ?? TICK_MS);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
