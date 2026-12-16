// The guardian (P6-093, docs/design/P6-090-self-repair.md, part 2): a small process that starts the server as its
// child, hears "I am alive" from it, and starts it again when it crashed or froze. It is `zenarch serve --guardian`:
// what `zenarch`, the icon and the login start use. It loads none of the server, so it stays small; it never
// touches an agent or a session: ending the server ends that one process, never a tool it launched.
// A wanted end is never a fault: `zenarch stop`, Ctrl+C, a normal exit, an update (then a whole new guardian starts).
import { type ChildProcess, spawn } from "node:child_process";
import { closeSync, writeSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { FreezeWatch, type Limits, LIMITS, nextWait, readGuardianOn } from "../core/guardian.ts";
import { takeGuardianLock } from "../core/guardian-lock.ts";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { candidatePorts, portFree, readServerFile, readTokenFile, removeServerFile, stableToken, startUrlFor, writeServerFile } from "../server/server-file.ts";
import type { Cause, ServerFault } from "./guardian-record.ts";
import { GUARDED_ENV, type FromServer, type ToServer } from "./guarded.ts";
import { openBrowser } from "./open.ts";
import { openLog } from "./server-log.ts";

/** The same name as TOKEN_ENV in server/serve.ts, which this process must not load. */
const RESTART_TOKEN = "ZENARCH_RESTART_TOKEN";

/** `zenarch serve --guardian`, unless the human turned the guardian off. */
export function wantsGuardian(argv: readonly string[], home?: string): boolean {
  return argv[0] === "serve" && argv.includes("--guardian") && !argv.includes("--no-guardian") && readGuardianOn(home ?? zenarchHome());
}

export interface GuardianOptions {
  home: string;
  /** The program of the server, and the arguments it got (no guardian flag). */
  entry: string;
  args: string[];
  limits?: Limits;
  /** The server talks in this terminal instead of the log file. */
  terminal?: boolean;
  say?(line: string): void;
  /** Starts the next ZenArch after an update; a seam for the tests. */
  renew?(args: string[]): void;
  open?(url: string): void;
}

/** How one run of the server ended. */
type End = { kind: "wanted"; code: number } | { kind: "renew"; port: number } | { kind: "failed"; cause: Cause; code: number | null };

/** The arguments of a later start: the same port, so the open page finds it again, and no second browser tab. Pure. */
export function laterArgs(args: readonly string[], port: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port") i++;
    else if (args[i] !== "--open" && args[i] !== "--no-open") out.push(args[i]!);
  }
  return [...out, "--port", String(port)];
}

export class Guardian {
  readonly #o: GuardianOptions;
  readonly #limits: Limits;
  readonly #starts: number[] = [];
  #args: string[];
  #child: ChildProcess | undefined;
  #stopping = false;
  #wake: (() => void) | undefined;
  #port: number | undefined;
  /** The fault being repaired: set by a crash, cleared by the first beat of a server that is ready again. */
  #fault: ServerFault | undefined;

  constructor(options: GuardianOptions) {
    this.#o = options;
    this.#limits = options.limits ?? LIMITS;
    this.#args = options.args;
  }

  get child(): ChildProcess | undefined {
    return this.#child;
  }

  /** A wanted stop: no new start. The server closes by itself, or is ended after a few seconds. */
  stop(): void {
    this.#stopping = true;
    this.#wake?.();
    this.#endChild();
  }

  /** Runs until a wanted end, or until the starts are used up. Returns the exit code. */
  async run(): Promise<number> {
    const { home } = this.#o;
    const lock = await takeGuardianLock(home, { key: () => this.#token(), child: () => this.#child?.pid, stop: () => this.stop() });
    if (lock === undefined) {
      this.#say("ZenArch already runs for this data folder.");
      return 0;
    }
    let code: number | { renew: number };
    try {
      code = await this.#loop();
    } finally {
      await lock.release();
    }
    if (typeof code === "number") return code;
    this.#renew(code.renew);
    return 0;
  }

  async #loop(): Promise<number | { renew: number }> {
    for (;;) {
      const end = await this.#once();
      if (end.kind === "wanted" || this.#stopping) return end.kind === "wanted" ? end.code : 0;
      if (end.kind === "renew") return { renew: end.port };
      const f = await this.#failed(end);
      if (!readGuardianOn(this.#o.home)) {
        this.#say(`The server stopped (code ${end.code ?? "none"}). The guardian is off, so it is not started again.`);
        return 1;
      }
      const wait = nextWait(this.#starts, performance.now(), this.#limits);
      let human = false;
      if (wait === undefined) {
        await this.#record({ ...f, try: 0 }, "set-aside");
        const choice = await this.#safeMode(end.cause);
        if (this.#stopping) return 0;
        if (choice === undefined) return 1;
        if (choice === "no-plugins" && !this.#args.includes("--no-plugins")) this.#args.push("--no-plugins");
        human = true;
      } else {
        this.#say(`The server ${end.cause === "no-heartbeat" ? "froze" : "stopped"} (code ${end.code ?? "none"}). It starts again in ${wait / 1000} s.`);
        await this.#sleep(wait);
        if (this.#stopping) return 0;
      }
      this.#starts.push(performance.now());
      this.#fault = { ...f, try: f.try + 1, human };
      await this.#record(this.#fault, "started");
    }
  }

  #token(): string | undefined {
    return readTokenFile(this.#o.home) ?? readServerFile(this.#o.home)?.token;
  }

  /**
   * Safe mode (P6-094): one small page on the port of the server, until the human picks a button or stops ZenArch.
   * Undefined when even that page cannot be served.
   */
  async #safeMode(reason: Cause): Promise<"retry" | "no-plugins" | undefined> {
    const { home, terminal } = this.#o;
    try {
      const [{ startSafeMode }, { tailLog }] = await Promise.all([import("../server/safe-mode.ts"), import("./server-log.ts")]);
      const token = this.#token() ?? stableToken(home);
      const safe = await startSafeMode({ port: await this.#safePort(), token: () => readTokenFile(home) ?? token, reason, log: terminal === true ? undefined : tailLog(home) });
      writeServerFile(home, { pid: process.pid, port: safe.port, token, version: "" }); // so `zenarch` opens the safe page
      this.#say(`The server does not stay up. Safe mode answers on port ${safe.port}.`);
      if (this.#args.includes("--open")) (this.#o.open ?? openBrowser)(startUrlFor(safe.port, token));
      this.#args = laterArgs(this.#args, safe.port);
      const choice = await Promise.race([safe.choice, new Promise<undefined>((resolve) => (this.#stopping ? resolve(undefined) : (this.#wake = () => resolve(undefined))))]);
      await safe.close();
      removeServerFile(home, process.pid);
      return choice;
    } catch (e) {
      this.#say(`The server does not stay up, and safe mode cannot start (${(e as NodeJS.ErrnoException).code ?? "error"}). Start ZenArch again with: zenarch`);
      return undefined;
    }
  }

  /** The port the server had; before its first start, the one it was asked to take. */
  async #safePort(): Promise<number> {
    const at = this.#args.indexOf("--port");
    const asked = this.#port ?? (at < 0 ? undefined : Number(this.#args[at + 1]));
    if (asked !== undefined && Number.isInteger(asked)) return asked;
    for (const p of candidatePorts()) if (await portFree(p)) return p;
    return 0;
  }

  /** Start the server once and wait for its end. */
  async #once(): Promise<End> {
    const { home, entry, terminal } = this.#o;
    const token = readTokenFile(home); // the token may have changed since this process started
    const env = { ...process.env, [GUARDED_ENV]: this.#fault?.cause ?? "1", ...(token === undefined ? {} : { [RESTART_TOKEN]: token }) };
    const log = terminal === true ? undefined : openLog(home);
    const began = performance.now();
    const out = log ?? "inherit";
    const child = spawn(process.execPath, [entry, "serve", ...this.#args], { env, windowsHide: true, stdio: ["ignore", out, out, "ipc"] });
    this.#child = child;
    if (log !== undefined) closeSync(log);
    const watch = new FreezeWatch(began, this.#limits);
    let end: End | undefined;
    let ready = false;
    child.on("message", (m: FromServer) => {
      watch.beat(performance.now());
      if (m?.t === "ready") {
        ready = true;
        this.#port = m.port;
        this.#args = laterArgs(this.#args, m.port);
      } else if (m?.t === "bye" && (m.code === 0 || this.#port === undefined)) end = { kind: "wanted", code: m.code };
      else if (m?.t === "renew") end = { kind: "renew", port: m.port };
      else if (m?.t === "beat" && ready && this.#fault !== undefined) {
        const done = { ...this.#fault, ms: Math.round(performance.now() - began) };
        this.#fault = undefined;
        this.#say("The server runs again.");
        void this.#record(done, "repaired").then(() => {
          if (child.connected) child.send({ t: "recorded" } satisfies ToServer, () => undefined); // a closed pipe is seen by "exit"
        });
      }
    });
    const look = setInterval(() => {
      if (!watch.frozen(performance.now())) return;
      end ??= { kind: "failed", cause: "no-heartbeat", code: null };
      child.kill("SIGKILL");
    }, this.#limits.beatMs);
    const code = await new Promise<number | null>((resolve) => {
      child.once("exit", (c) => resolve(c));
      child.once("error", () => resolve(null)); // it could not even start
    });
    clearInterval(look);
    this.#child = undefined;
    if (child.pid !== undefined) removeServerFile(home, child.pid);
    if (end !== undefined) return end;
    return code === 0 ? { kind: "wanted", code: 0 } : { kind: "failed", cause: ready ? "crashed" : "start-failed", code };
  }

  /** The fault after a failed run: the same one while no start has repaired it. */
  async #failed(end: End & { kind: "failed" }): Promise<ServerFault> {
    if (this.#fault !== undefined) {
      await this.#record(this.#fault, "rolled-back");
      return { ...this.#fault, cause: end.cause, code: end.code };
    }
    const { newIncident } = await import("./guardian-record.ts");
    return { incident: newIncident(), try: 0, cause: end.cause, code: end.code, ms: 0 };
  }

  async #record(f: ServerFault, result: "started" | "repaired" | "rolled-back" | "set-aside"): Promise<void> {
    const { recordFault } = await import("./guardian-record.ts");
    recordFault(this.#o.home, f, result);
  }

  /** After an update this process holds old code: a new guardian takes over with the same port and token. */
  #renew(port: number): void {
    const args = laterArgs(this.#args, port).filter((a) => a !== "--no-plugins"); // a new version may have cured it
    if (this.#o.renew !== undefined) this.#o.renew(args);
    else {
      const token = readTokenFile(this.#o.home);
      const env = { ...process.env, ...(token === undefined ? {} : { [RESTART_TOKEN]: token }) };
      spawn(process.execPath, [this.#o.entry, "serve", "--guardian", ...args], { detached: true, windowsHide: true, stdio: "ignore", env }).unref();
    }
  }

  #endChild(): void {
    const child = this.#child;
    if (child === undefined) return;
    if (child.connected) child.send({ t: "stop" } satisfies ToServer, () => undefined);
    else child.kill("SIGTERM");
    setTimeout(() => child.kill("SIGKILL"), this.#limits.stopMs).unref();
  }

  #sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      this.#wake = () => (clearTimeout(timer), resolve());
    });
  }

  #say(line: string): void {
    if (this.#o.say !== undefined) return this.#o.say(line);
    const text = `[guardian ${new Date().toISOString()}] ${line}\n`;
    if (this.#o.terminal === true) return void process.stderr.write(text);
    const log = openLog(this.#o.home);
    writeSync(log, text);
    closeSync(log);
  }
}

/** The process behind `zenarch serve --guardian`. */
export async function runGuardian(args: string[]): Promise<number> {
  const entry = process.argv[1];
  if (entry === undefined) return 1;
  const guardian = new Guardian({ home: ensureHome(zenarchHome()), entry, args: args.filter((a) => a !== "--guardian"), terminal: process.stdout.isTTY === true });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => guardian.stop());
  return guardian.run();
}
