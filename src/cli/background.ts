// `zenarch` with no command and `zenarch stop` (#169): the server runs in the background,
// with no console window, so no terminal has to stay open. `zenarch serve` stays the foreground form.
// Server output goes to <home>/logs/server.log (rotated once at 1 MB).
import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { findRunning, readServerFile, removeServerFile, startUrlFor, type ServerInfo } from "../server/server-file.ts";
import { cliBin } from "./autostart.ts";
import type { Io } from "./main.ts";
import { openBrowser } from "./open.ts";

const USAGE = "Usage: zenarch [--port <n>] [--no-paperclip] [--no-open] [--verbose]";
const LOG_LIMIT = 1024 * 1024;

export interface StartDeps {
  find(home: string): Promise<ServerInfo | undefined>;
  /** Starts `zenarch serve <args>` detached; exited() turns true if it stops early. */
  spawnServer(home: string, args: string[]): { exited: () => boolean };
  open(url: string): void;
  waitMs: number;
}

export function logFile(home: string): string {
  return path.join(home, "logs", "server.log");
}

function spawnDetached(home: string, args: string[]): { exited: () => boolean } {
  const file = logFile(home);
  mkdirSync(path.dirname(file), { recursive: true });
  try {
    if (statSync(file).size > LOG_LIMIT) renameSync(file, `${file}.1`);
  } catch {
    // No log yet.
  }
  const fd = openSync(file, "a");
  let exited = false;
  try {
    const child = spawn(process.execPath, [cliBin(), "serve", ...args], { detached: true, windowsHide: true, stdio: ["ignore", fd, fd] });
    child.on("exit", () => void (exited = true));
    child.on("error", () => void (exited = true));
    child.unref();
  } finally {
    closeSync(fd);
  }
  return { exited: () => exited };
}

const realDeps: StartDeps = { find: (home) => findRunning(home), spawnServer: spawnDetached, open: openBrowser, waitMs: 20_000 };

/** Reuses the running server or starts one in the background, opens the browser, and returns. */
export async function runStart(args: string[], io: Io, deps: StartDeps = realDeps): Promise<number> {
  const pass: string[] = [];
  let open = true;
  let verbose = false;
  let port: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--no-open") open = false;
    else if (a === "--open") open = true;
    else if (a === "--verbose") verbose = true;
    else if (a === "--no-paperclip") pass.push(a);
    else if (a === "--port" && /^\d{1,5}$/.test(args[i + 1] ?? "")) pass.push(a, (port = args[++i]!));
    else {
      io.err(USAGE);
      return 2;
    }
  }
  const home = ensureHome(zenarchHome());
  let info = port === undefined ? await deps.find(home) : undefined;
  if (info === undefined) {
    const child = deps.spawnServer(home, pass);
    const end = Date.now() + deps.waitMs;
    while (info === undefined && !child.exited() && Date.now() < end) {
      await sleep(150);
      info = await deps.find(home);
    }
  }
  if (info === undefined) {
    io.err(`ZenArch did not start. Details: ${logFile(home)}`);
    return 1;
  }
  const url = startUrlFor(info.port, info.token);
  if (open) deps.open(url);
  io.out(open ? "ZenArch is open in your browser." : `ZenArch is running on port ${info.port}.`);
  if (verbose) io.out(`  ${url}\n  Log: ${logFile(home)}\n  Stop: zenarch stop`);
  return 0;
}

/** Stops the background server named by server.json. */
export async function runStop(args: string[], io: Io, find: StartDeps["find"] = realDeps.find): Promise<number> {
  if (args.length > 0) {
    io.err("Usage: zenarch stop");
    return 2;
  }
  const home = zenarchHome();
  const info = readServerFile(home);
  if (info === undefined || (await find(home)) === undefined) {
    io.out("ZenArch is not running.");
    return 0;
  }
  try {
    process.kill(info.pid);
  } catch (e) {
    io.err(`Cannot stop ZenArch (pid ${info.pid}): ${(e as Error).message}`);
    return 1;
  }
  for (let i = 0; i < 30 && (await find(home)) !== undefined; i++) await sleep(100);
  removeServerFile(home, info.pid);
  io.out("ZenArch stopped.");
  return 0;
}
