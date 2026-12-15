// The host side of an isolated plugin (task P4-012, design docs/design/P4-001-plugin-isolation.md).
// Forks src/core/plugin-child.mjs under Node's permission model, with a memory cap and a short environment.
// The host owns the event bus (rule 14): the child's emits are size-capped, must name an event the host
// knows, and pass that event's zod schema on the bus; events reach the child only for names it subscribed to.
// Stop: send "dispose", wait, then kill. The host never restarts a child here (crash handling: P4-013).

import { type ChildProcess, fork as nodeFork } from "node:child_process";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

import type { Disposer, EventBus, EventDef } from "./events.ts";
import type { Manifest } from "./manifest.ts";
import { isolationFlags } from "./plugin-flags.ts";

export const CHILD_SHIM = fileURLToPath(new URL("./plugin-child.mjs", import.meta.url));
/** The largest message a child may send, in characters of JSON. */
export const MAX_MESSAGE = 64 * 1024;

export interface HostOptions {
  manifest: Manifest;
  pluginDir: string;
  /** The plugin's main file, inside pluginDir. */
  entry: string;
  dataDir: string;
  bus: EventBus;
  /** The events the host lets this plugin subscribe to and emit. */
  events: readonly EventDef<unknown>[];
  /** Heap cap of the child, in MB. Default 128. */
  memoryMb?: number;
  /** Called once for each problem: a dropped message, an error the child reported, an access refused. */
  onProblem?: (problem: { kind: "dropped" | "error" | "denied"; detail: string }) => void;
  /** Called when the child exits, with its code, and whether stop() asked for it. */
  onExit?: (code: number | null, stopped: boolean) => void;
  fork?: typeof nodeFork;
  userHome?: string;
}

/** The only variables a child sees: enough to run Node, nothing of ZenArch's. */
export function childEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["PATH", "Path", "SystemRoot"]) {
    const value = env[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export class IsolatedPlugin {
  readonly #o: HostOptions;
  readonly #events: Map<string, EventDef<unknown>>;
  readonly #subs = new Map<string, Disposer>();
  #child: ChildProcess | undefined;
  #stopping = false;

  constructor(options: HostOptions) {
    this.#o = options;
    this.#events = new Map(options.events.map((e) => [e.name, e]));
  }

  get running(): boolean {
    return this.#child !== undefined && this.#child.exitCode === null && this.#child.signalCode === null;
  }

  /** Start the child and activate the plugin. Resolves when the plugin is ready; rejects on its first error. */
  start(options: Record<string, unknown> = {}): Promise<void> {
    if (this.#child) throw new Error(`plugin "${this.#o.manifest.name}" is already started`);
    const o = this.#o;
    // Real paths: the permission model checks them, and a temp folder or home may sit behind a link (macOS /var).
    const real = (p: string) => realpathSync.native(p);
    const flags = isolationFlags(o.manifest, { pluginDir: real(o.pluginDir), dataDir: real(o.dataDir), shim: real(CHILD_SHIM), userHome: o.userHome ?? homedir() });
    const child = (o.fork ?? nodeFork)(CHILD_SHIM, [], { execArgv: [...flags, `--max-old-space-size=${o.memoryMb ?? 128}`], env: childEnv(), serialization: "json", stdio: ["ignore", "ignore", "ignore", "ipc"] });
    this.#child = child;
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (error?: Error) => {
        if (settled) return;
        settled = true;
        if (error) reject(error);
        else resolve();
      };
      child.on("message", (message) => this.#receive(message, settle));
      child.on("exit", (code) => {
        for (const dispose of this.#subs.values()) dispose();
        this.#subs.clear();
        settle(new Error(`plugin "${o.manifest.name}" exited with code ${code}`));
        o.onExit?.(code, this.#stopping);
      });
      child.send({ t: "activate", entry: real(o.entry), manifest: o.manifest, options });
    });
  }

  /** Ask the plugin to clean up, then kill the child if it has not exited after `graceMs`. */
  async stop(graceMs = 2000): Promise<void> {
    const child = this.#child;
    if (!child || !this.running) return;
    this.#stopping = true;
    const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    if (child.connected) child.send({ t: "dispose" });
    const timer = setTimeout(() => child.kill("SIGKILL"), graceMs);
    await exited;
    clearTimeout(timer);
  }

  #receive(message: unknown, settle: (error?: Error) => void): void {
    const o = this.#o;
    const problem = (kind: "dropped" | "error" | "denied", detail: string) => o.onProblem?.({ kind, detail });
    let size: number;
    try {
      size = JSON.stringify(message).length;
    } catch {
      return problem("dropped", "not JSON");
    }
    if (size > MAX_MESSAGE) return problem("dropped", `message of ${size} characters`);
    const m = message as { t?: unknown; name?: unknown; payload?: unknown; message?: unknown; code?: unknown };
    if (m.t === "ready") return settle();
    if (m.t === "error") {
      const detail = String(m.message);
      problem(m.code === "ERR_ACCESS_DENIED" ? "denied" : "error", detail);
      return settle(new Error(detail));
    }
    const def = typeof m.name === "string" ? this.#events.get(m.name) : undefined;
    if (m.t === "on" || m.t === "off" || m.t === "emit") {
      if (!def) return problem("dropped", `unknown event ${String(m.name)}`);
      if (m.t === "on" && !this.#subs.has(def.name)) {
        this.#subs.set(def.name, o.bus.on(def, (payload) => void (this.#child?.connected && this.#child.send({ t: "event", name: def.name, payload }))));
      } else if (m.t === "off") {
        this.#subs.get(def.name)?.();
        this.#subs.delete(def.name);
      } else if (m.t === "emit") {
        o.bus.emit(def, m.payload).catch((error: Error) => problem("dropped", `${def.name}: ${error.message}`));
      }
      return;
    }
    if (m.t !== "disposed") problem("dropped", `unknown message ${String(m.t)}`);
  }
}
