// Crash handling for an isolated plugin (task P4-013, design docs/design/P4-001-plugin-isolation.md).
// A child that exits without being asked to is "crashed". It is started again at most `maxRestarts`
// times, with a growing wait (1 s, 2 s, 4 s by default); after that it stays crashed until the human
// enables it again. Every crash and the final give-up are written to the audit log. A crash never
// throws into the core.

import type { AuditLog } from "./audit.ts";

export type SupervisedState = "enabled" | "disabled" | "crashed";

/** What the supervisor needs from a plugin process: IsolatedPlugin fits. */
export interface Startable {
  start(options?: Record<string, unknown>): Promise<void>;
  stop(graceMs?: number): Promise<void>;
}

export interface SupervisorOptions {
  name: string;
  /** Makes a new process wrapper; `onExit` must be called when that process exits. */
  create(onExit: (code: number | null, stopped: boolean) => void): Startable;
  audit?: Pick<AuditLog, "append">;
  maxRestarts?: number;
  /** Wait before restart n (1, 2, 3...), in ms. Default 1000 * 2^(n-1). */
  backoffMs?: (n: number) => number;
}

export class PluginSupervisor {
  readonly #o: SupervisorOptions;
  #state: SupervisedState = "disabled";
  #current: Startable | undefined;
  #restarts = 0;
  #timer: NodeJS.Timeout | undefined;
  #options: Record<string, unknown> = {};

  constructor(options: SupervisorOptions) {
    this.#o = options;
  }

  get state(): SupervisedState {
    return this.#state;
  }

  get restarts(): number {
    return this.#restarts;
  }

  /** True once every restart was used up: it stays off until someone enables it again. */
  get gaveUp(): boolean {
    return this.#state === "crashed" && this.#timer === undefined;
  }

  /** Start the plugin. Resets the restart count (the human enabled it). */
  async enable(options: Record<string, unknown> = this.#options): Promise<void> {
    if (this.#state === "enabled") return;
    this.#options = options;
    this.#restarts = 0;
    this.#state = "enabled";
    await this.#launch();
  }

  /** One clean start (a repair, P6-098): when it does not stay up for `stayMs`, it is left off, with no more restarts. */
  async startOnce(stayMs: number): Promise<void> {
    await this.enable();
    await new Promise((resolve) => setTimeout(resolve, stayMs));
    if (this.#state === "enabled" && this.#restarts === 0) return;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const current = this.#current;
    this.#current = undefined;
    await current?.stop();
    if (this.#state !== "disabled") this.#state = "crashed";
    throw new Error("the plugin does not stay up");
  }

  /** Stop the plugin and any pending restart. */
  async disable(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#state = "disabled";
    const current = this.#current;
    this.#current = undefined;
    await current?.stop();
  }

  async #launch(): Promise<void> {
    const proc = this.#o.create((code, stopped) => this.#exited(proc, code, stopped));
    this.#current = proc;
    try {
      await proc.start(this.#options);
    } catch {
      // silent: the exit handler sees the same failure and decides on a restart.
    }
  }

  #exited(proc: Startable, code: number | null, stopped: boolean): void {
    if (stopped || proc !== this.#current || this.#state === "disabled") return;
    this.#current = undefined;
    const max = this.#o.maxRestarts ?? 3;
    const giveUp = this.#restarts >= max;
    this.#state = "crashed";
    this.#record("plugin.isolated.crash", { code, restarts: this.#restarts, giveUp });
    if (giveUp) return;
    this.#restarts += 1;
    const wait = (this.#o.backoffMs ?? ((n) => 1000 * 2 ** (n - 1)))(this.#restarts);
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      if (this.#state !== "crashed") return;
      this.#state = "enabled";
      void this.#launch();
    }, wait);
  }

  #record(action: string, detail: Record<string, unknown>): void {
    try {
      this.#o.audit?.append({ actor: "zenarch", action, target: this.#o.name, detail });
    } catch {
      // silent: A broken audit tail must not turn a plugin crash into a core crash.
    }
  }
}
