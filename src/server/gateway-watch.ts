// The gateway watch (P6-132, design docs/design/P6-125-connect-first.md part 5). While at least one page is on the live
// stream and the local model is on, it looks at the active gateway with the light GET /models: every 60 s, every 20 s
// while it is down, and at once after a chat reply that failed with `unreachable`. Never a chat request. With no page
// open it asks nothing. A failure is tried again after 1, 2 and 4 s before the state says "down" (a key problem is
// not retried: "needs-key"). When the active gateway is down it looks at the other SAVED gateways only; one that
// answers is offered, never taken: nothing switches unless the person saved "always", and then the state and the audit
// say so each time (rule 5). Timers are unref'd. The clock is injected, so tests need no real waiting.
import { readKey, readSettings } from "../core/local-model.ts";
import { lightCheck, readAlways, switchTo } from "./gateway-switch.ts";
import type { Light } from "./gateway-switch.ts";

export interface Clock {
  now(): number;
  /** Wait; used between two tries. */
  sleep(ms: number): Promise<void>;
  /** Call `fn` once after `ms`; returns the cancel. */
  after(ms: number, fn: () => void): () => void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref()),
  after: (ms, fn) => {
    const t = setTimeout(fn, ms);
    t.unref();
    return () => clearTimeout(t);
  },
};

export const UP_MS = 60_000;
export const DOWN_MS = 20_000;
export const RETRY_WAITS_MS: readonly number[] = [1000, 2000, 4000];

export interface WatchState {
  state: "up" | "down" | "needs-key";
  gatewayId: string;
  /** When the state or the gateway last changed (ISO). */
  since: string;
  code?: string;
  /** Down, and another saved gateway answers: ask the person. */
  offer?: { gatewayId: string; name: string };
  /** The watcher itself switched, because the person saved "always". Stays until the next change. */
  switched?: { from: string; name: string };
}

export interface WatchOptions {
  home: string;
  clock?: Clock;
  /** Pages on the live stream. */
  pages(): number;
  onChange?(view: WatchView): void;
  audit?(e: { action: string; target: string; detail: unknown }): void;
}

/** What the live event and GET /api/assistant carry: the state (null: not known, nothing looked at) and the person's "always". */
export type WatchView = { watch: WatchState | null; always: boolean };

export class GatewayWatch {
  readonly #o: WatchOptions;
  readonly #clock: Clock;
  #state: WatchState | null = null;
  #cancel: (() => void) | undefined;
  #running = false;
  #again = false;
  #stopped = false;

  constructor(o: WatchOptions) {
    this.#o = o;
    this.#clock = o.clock ?? realClock;
  }

  view(): WatchView {
    return { watch: this.#state === null ? null : { ...this.#state }, always: readAlways(this.#o.home) };
  }

  /** Arm the timer. Nothing is asked until a page is open. */
  start(): void {
    this.#stopped = false;
    this.#schedule();
  }

  stop(): void {
    this.#stopped = true;
    this.#cancel?.();
    this.#cancel = undefined;
  }

  /** A page connected: look now. */
  poke(): void {
    void this.tick();
  }

  /** A chat reply failed: only `unreachable` means the gateway may be gone. */
  chatFailed(code: string): void {
    if (code === "unreachable") void this.tick();
  }

  /** One look, with its tries. Never throws. A call while one runs asks for one more look afterwards. */
  async tick(): Promise<void> {
    if (this.#running) {
      this.#again = true;
      return;
    }
    this.#running = true;
    try {
      do {
        this.#again = false;
        await this.#round().catch(() => undefined); // silent: a failed round leaves the last state on the page, and the next round tries again
      } while (this.#again && !this.#stopped);
    } finally {
      this.#running = false;
      this.#schedule();
    }
  }

  #schedule(): void {
    this.#cancel?.();
    this.#cancel = undefined;
    if (this.#stopped) return;
    this.#cancel = this.#clock.after(this.#state?.state === "down" ? DOWN_MS : UP_MS, () => void this.tick());
  }

  #set(next: Omit<WatchState, "since"> | null): void {
    const old = this.#state;
    if (next === null) {
      if (old === null) return;
      this.#state = null;
    } else {
      const same = old !== null && old.state === next.state && old.gatewayId === next.gatewayId && old.code === next.code;
      const since = same ? old.since : new Date(this.#clock.now()).toISOString();
      const made: WatchState = { ...next, since };
      if (old !== null && JSON.stringify(old) === JSON.stringify(made)) return;
      this.#state = made;
    }
    this.#o.onChange?.(this.view());
  }

  async #round(): Promise<void> {
    const { home } = this.#o;
    const s = readSettings(home);
    const g = s.gateways.find((x) => x.id === s.active);
    if (!s.local.enabled || g === undefined) return this.#set(null);
    if (this.#o.pages() === 0) return; // silent: no page, no request
    let light = await lightCheck(home, g.id);
    for (const wait of RETRY_WAITS_MS) {
      if (light.ok || needsKey(light)) break;
      await this.#clock.sleep(wait);
      if (this.#stopped || this.#o.pages() === 0) return;
      light = await lightCheck(home, g.id);
    }
    if (light.ok) return this.#set({ state: "up", gatewayId: g.id, ...(this.#state?.switched !== undefined && this.#state.gatewayId === g.id ? { switched: this.#state.switched } : {}) });
    if (needsKey(light)) return this.#set({ state: "needs-key", gatewayId: g.id, code: readKey(home, g.id) === undefined ? "needs-key" : "key-refused" });
    const down = { state: "down" as const, gatewayId: g.id, code: light.code };
    // The other SAVED gateways only. Never a place that was only found.
    for (const other of s.gateways.filter((x) => x.id !== g.id)) {
      if (!(await lightCheck(home, other.id)).ok) continue;
      if (!readAlways(home)) return this.#set({ ...down, offer: { gatewayId: other.id, name: other.name } });
      const done = await switchTo(home, other.id);
      if (!done.ok) continue;
      this.#o.audit?.({ action: "assistant.gateway.switch", target: other.id, detail: { from: g.id, auto: true, reason: light.code } });
      return this.#set({ state: "up", gatewayId: other.id, switched: { from: g.id, name: other.name } });
    }
    this.#set(down);
  }
}

const needsKey = (l: Light): boolean => !l.ok && (l.status === 401 || l.status === 403);
