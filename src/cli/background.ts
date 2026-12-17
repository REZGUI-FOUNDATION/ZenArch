// `zenarch` with no command and `zenarch stop` (#169): the server runs in the background,
// with no console window, so no terminal has to stay open. `zenarch serve` stays the foreground form.
// Server output goes to <home>/logs/server.log (rotated once at 1 MB).
import { spawn } from "node:child_process";
import { closeSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { stopGuardian } from "../core/guardian-lock.ts";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { findRunning, readServerFile, readTokenFile, removeServerFile, startUrlFor, type ServerInfo } from "../server/server-file.ts";
import { cliBin, writeAutostart } from "./autostart.ts";
import { banner, glyphs, tickLine, type Depth, type Glyphs } from "./banner.ts";
import { compareVersions } from "../core/update.ts";
import { version, type Io } from "./main.ts";
import { openBrowser } from "./open.ts";
import { say } from "./say.ts";
import { logFile, openLog } from "./server-log.ts";
import { applyShortcut, shortcutOnFirstRun } from "./shortcut.ts";
import { terminalWaiter, type Waiter } from "./waiting.ts";

const USAGE = "Usage: zenarch [--port <n>] [--no-paperclip] [--openclaw <ws://127.0.0.1:port>] [--no-open] [--no-wait] [--no-guardian] [--verbose]";

export interface StartDeps {
  find(home: string): Promise<ServerInfo | undefined>;
  /** Starts `zenarch serve <args>` detached; exited() turns true if it stops early. */
  spawnServer(home: string, args: string[]): { exited: () => boolean };
  open(url: string): void;
  /** Adds the desktop icon on the first interactive run; true if added now. */
  firstRun(home: string): boolean;
  waitMs: number;
  /** Ends the running server, so a newer install can take its place. Not set: a running server is always kept. */
  stop?(home: string): Promise<void>;
  /** The branded screen (P1-063): set only when stdout is a terminal. */
  screen?: () => Screen | undefined;
  /** The moving line while ZenArch starts (P6-146). Not set: no line. */
  waiter?: (noWait: boolean) => Waiter;
}

export interface Screen {
  depth: Depth;
  glyphs: Glyphs;
  version: string;
}

/** A terminal gets the mark; a pipe, the icon (wscript, no console) and autostart get nothing. */
function terminalScreen(): Screen | undefined {
  if (process.stdout.isTTY !== true) return undefined;
  return { depth: process.stdout.getColorDepth() as Depth, glyphs: glyphs(process.platform, process.env), version: version() };
}

function spawnDetached(home: string, args: string[]): { exited: () => boolean } {
  const fd = openLog(home);
  let exited = false;
  try {
    const child = spawn(process.execPath, [cliBin(), "serve", ...args], { detached: true, windowsHide: true, stdio: ["ignore", fd, fd] });
    child.on("exit", (code) => void (exited = code !== 0)); // 0: ZenArch already runs here, keep looking for it
    child.on("error", () => void (exited = true));
    child.unref();
  } finally {
    closeSync(fd);
  }
  return { exited: () => exited };
}

/** First run: autostart at login (board default, 14/12/2026) and the desktop icon. */
function firstRunSetup(on: boolean): void {
  try {
    writeAutostart();
  } catch {
    // silent: no autostart folder: the icon still works.
  }
  applyShortcut(on);
}

const realDeps: StartDeps = { find: (home) => findRunning(home), spawnServer: spawnDetached, open: openBrowser, firstRun: (home) => shortcutOnFirstRun(home, firstRunSetup), waitMs: 45_000, // time for the guardian to use up its starts and show the safe page (P6-094)
  screen: terminalScreen,
  waiter: terminalWaiter,
  stop: async () => void (await runStop([], { out: () => undefined, err: () => undefined })) };

/** True when the running server is from an older ZenArch than this one: after an upgrade it would go on serving the old code. */
export function isOlder(running: string, installed: string): boolean {
  return /^\d+\.\d+\.\d+/.test(running) && compareVersions(installed, running) > 0;
}

/** Reuses the running server or starts one in the background, opens the browser, and returns. */
export async function runStart(args: string[], io: Io, deps: StartDeps = realDeps): Promise<number> {
  const pass: string[] = [];
  let open = true;
  let guardian = true;
  let verbose = false;
  let wait = true;
  let port: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--no-open") open = false;
    else if (a === "--open") open = true;
    else if (a === "--verbose") verbose = true;
    else if (a === "--no-wait") wait = false;
    else if (a === "--no-guardian") guardian = false;
    else if (a === "--no-paperclip") pass.push(a);
    else if (a === "--openclaw" && args[i + 1] !== undefined) pass.push(a, args[++i]!);
    else if (a === "--port" && /^\d{1,5}$/.test(args[i + 1] ?? "")) pass.push(a, (port = args[++i]!));
    else {
      io.err(USAGE);
      return 2;
    }
  }
  // The guardian starts the server again when it crashes (P6-093), unless Settings or this flag turn it off.
  if (guardian) pass.push("--guardian");
  const home = ensureHome(zenarchHome());
  // Never from the icon or autostart (--no-wait): they keep no window.
  const screen = wait ? deps.screen?.() : undefined;
  if (screen) io.out(banner(screen.version, screen.depth, screen.glyphs));
  const line = (s: string): string => (screen ? tickLine(s, screen.depth, screen.glyphs) : s);
  let info = port === undefined ? await deps.find(home) : undefined;
  if (info !== undefined && deps.stop !== undefined && isOlder(info.version, version())) {
    io.out(line(say("upgrading", info.version, version())));
    await deps.stop(home);
    info = await deps.find(home); // still there: it could not be ended, so open that one
  }
  if (info === undefined && !wait) {
    // The desktop icon: the server opens the browser itself, so the launcher can exit now.
    deps.spawnServer(home, open ? [...pass, "--open"] : pass);
    return 0;
  }
  if (info === undefined) {
    const stopLine = deps.waiter?.(!wait).start("Starting ZenArch", "Still starting. The first start can take a while.");
    const child = deps.spawnServer(home, pass);
    const end = Date.now() + deps.waitMs;
    try {
      while (info === undefined && !child.exited() && Date.now() < end) {
        await sleep(150);
        info = await deps.find(home);
      }
    } finally {
      stopLine?.();
    }
  }
  if (info === undefined) {
    io.err(say("notStarted", logFile(home)));
    return 1;
  }
  const url = startUrlFor(info.port, info.token);
  if (open) deps.open(url);
  if (open && wait && deps.firstRun(home)) io.out(line(say("iconAdded")));
  io.out(line(open ? say("open") : say("running", String(info.port))));
  if (verbose) io.out(`  ${url}\n  Log: ${logFile(home)}\n  Stop: zenarch stop`);
  return 0;
}

const kill = (pid: number | undefined): void => {
  try {
    if (pid !== undefined) process.kill(pid, "SIGKILL");
  } catch {
    // silent: already gone.
  }
};

/** Stops the guardian and its server; a server with no guardian is the one named by server.json. */
export async function runStop(args: string[], io: Io, find: StartDeps["find"] = realDeps.find, stopGuard: typeof stopGuardian = stopGuardian, waiter: Waiter = terminalWaiter()): Promise<number> {
  if (args.length > 0) {
    io.err("Usage: zenarch stop");
    return 2;
  }
  return waiter.during("Stopping ZenArch", () => stopNow(io, find, stopGuard), "Still stopping. Waiting for the server to end.");
}

async function stopNow(io: Io, find: StartDeps["find"], stopGuard: typeof stopGuardian): Promise<number> {
  const home = zenarchHome();
  const info = readServerFile(home);
  const guard = await stopGuard(home, readTokenFile(home) ?? info?.token);
  if (guard !== "none") {
    if (guard !== "stopped") {
      // It answered with its own number but did not end: end it first, or it would start the server again.
      kill(guard.pid);
      kill(guard.child);
      if (guard.child !== undefined) removeServerFile(home, guard.child);
    }
    io.out(say("stopped"));
    return 0;
  }
  if (info === undefined || (await find(home)) === undefined) {
    io.out(say("notRunning"));
    return 0;
  }
  try {
    process.kill(info.pid);
  } catch (e) {
    io.err(say("cantStop", String(info.pid), (e as Error).message));
    return 1;
  }
  for (let i = 0; i < 30 && (await find(home)) !== undefined; i++) await sleep(100);
  removeServerFile(home, info.pid);
  io.out(say("stopped"));
  return 0;
}
