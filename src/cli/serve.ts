// zenarch serve: start the ZenArch server on 127.0.0.1 (part 1.10, #104).
// Prints the start URL once: open it in your browser; it swaps the token for a cookie. Only a terminal gets the token:
// when the output goes to the log (the background server, the guardian), the address is printed without it (audit 1.3).
// `zenarch` with no command runs this with --open (#111).
import { loopbackUrl } from "../adapters/openclaw/client.ts";
import { LIMITS } from "../core/guardian.ts";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { codeLine } from "../core/problems.ts";
import { guardProcess } from "../server/crash-guard.ts";
import { serve, TOKEN_ENV } from "../server/serve.ts";
import { candidatePorts, findRunning, portFree, readServerFile, removeServerFile, stableToken, startUrlFor, writeServerFile } from "../server/server-file.ts";
import { hasEvents, pidAlive, portHolder, type PortHolder } from "./doctor.ts";
import { isGuarded, restartedAfter, tell, whenAskedToStop, whenRecorded } from "./guarded.ts";
import { version, type Io } from "./main.ts";
import { openBrowser } from "./open.ts";
import { say } from "./say.ts";
import { hideTokens } from "./server-log.ts";
import { showStartError } from "./start-error.ts";

const USAGE = "Usage: zenarch [serve] [--port <n>] [--no-paperclip] [--no-plugins] [--openclaw <ws://127.0.0.1:port>] [--open | --no-open] [--guardian | --no-guardian]";

/** Why ZenArch did not get port 3700 (audit, low): an older or slow ZenArch is not "another program". Pure. */
export function busyLine(holder: PortHolder, port: number): string {
  if (holder === "zenarch-slow") return `Port 3700 is held by ZenArch, which is slow to answer, so this one uses ${port}.`;
  if (holder === "zenarch") return `Port 3700 is held by another ZenArch (an older version or another data folder), so this one uses ${port}.`;
  return `Port 3700 is busy (another program), so ZenArch uses ${port}.`;
}

/** The start address as printed: whole on a terminal, else without its token, with the way to open it signed in. Pure. */
export function shownUrl(url: string, terminal: boolean): string {
  if (terminal) return url;
  return `${hideTokens(url)}  (the sign-in token is not printed here: run "zenarch" to open it signed in)`;
}

/**
 * A ZenArch that is alive but did not answer in time (audit 18/12/2026): server.json names a living process and its port is
 * taken. Then this command opens that one instead of starting a second server next to it. Pure apart from its deps.
 */
export async function slowRunning(info: { pid: number; port: number; token: string } | undefined, alive: (pid: number) => boolean, free: (port: number) => Promise<boolean>): Promise<{ port: number; token: string } | undefined> {
  if (info === undefined || info.pid === process.pid || !alive(info.pid)) return undefined;
  return (await free(info.port)) ? undefined : { port: info.port, token: info.token };
}

/** Resolves only after Ctrl+C (or SIGTERM) has stopped the server. */
export async function runServe(args: string[], io: Io): Promise<number> {
  let port: number | undefined;
  let open = false;
  let paperclip = true;
  let plugins = true;
  let openclaw: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--port" && args[i + 1] !== undefined) port = Number(args[++i]);
    else if (a === "--no-paperclip") paperclip = false;
    else if (a === "--no-plugins") plugins = false;
    else if (a === "--openclaw" && args[i + 1] !== undefined) openclaw = args[++i]!;
    else if (a === "--open") open = true;
    else if (a === "--no-open") open = false;
    else if (a === "--guardian" || a === "--no-guardian") continue; // decided before this runs (zenarch.ts)
    else {
      io.err(USAGE);
      return 2;
    }
  }
  if (openclaw !== undefined) {
    try {
      loopbackUrl(openclaw);
    } catch (e) {
      io.err(`--openclaw: ${(e as Error).message}`);
      return 2;
    }
  }
  if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536)) {
    io.err(USAGE);
    return 2;
  }
  const home = ensureHome(zenarchHome());
  const earlier = readServerFile(home); // read before this server writes its own
  const terminal = process.stdout.isTTY === true;
  // One step (#166): if ZenArch already runs, open it signed in instead of failing on the port.
  const answering = port === undefined ? await findRunning(home) : undefined;
  const slow = port === undefined && answering === undefined && !isGuarded() ? await slowRunning(earlier, pidAlive, portFree) : undefined;
  const live = answering ?? slow;
  if (live !== undefined) {
    const url = startUrlFor(live.port, live.token);
    const state = slow !== undefined ? " It is slow to answer right now; no second server was started." : "";
    io.out(`ZenArch is already running on port ${live.port}.${state}${open ? " Opening it in your browser." : ""}\n  ${shownUrl(url, terminal)}`);
    if (open) openBrowser(url);
    return 0;
  }
  const restartToken = process.env[TOKEN_ENV];
  const token = restartToken !== undefined && /^[\w-]{32,}$/.test(restartToken) ? restartToken : stableToken(home);
  let chosen: number | undefined;
  for (const p of port === undefined ? candidatePorts() : [port]) {
    if (p === 0 || (await portFree(p))) {
      chosen = p;
      break;
    }
  }
  if (chosen === undefined) {
    const why = port === undefined ? say("portsBusy") : say("portBusy", String(port));
    io.err(why);
    io.err(codeLine("ZEN-SERVE-02", "zenarch --port <n>"));
    if (open) showStartError(home, why);
    return 1;
  }
  let running: Awaited<ReturnType<typeof serve>>;
  try {
    running = await serve({ home, port: chosen, paperclip, plugins, ...(openclaw !== undefined ? { openclaw } : {}), currentVersion: version(), token, ...(isGuarded() ? { guardian: { restartedAfter: restartedAfter(), noPlugins: !plugins, renew: (p: number) => tell({ t: "renew", port: p }), onRecorded: whenRecorded } } : {}) });
  } catch (e) {
    // Started from the icon or at login: no terminal shows this, so the browser does (#169).
    // With a guardian it may start on the next try; the guardian says so when it gives up.
    if (open && !isGuarded()) showStartError(home, (e as Error).message);
    io.err(codeLine("ZEN-SERVE-03", "zenarch restart"));
    throw e;
  }
  const server = running.server;
  const unguard = guardProcess(); // an error nobody caught is recorded (P6-140); a promise does not stop the server, an exception ends it with code 1
  writeServerFile(home, { pid: process.pid, port: server.port, token: server.token, version: version() });
  await tell({ t: "ready", port: server.port });
  if (port === undefined && server.port !== 3700) {
    io.out(busyLine(await portHolder(home, 3700, { server: () => earlier }), server.port));
    running.problems.report("ZEN-SERVE-01", { detail: server.port });
  }
  io.out(`ZenArch is running. Open this once:\n  ${shownUrl(server.startUrl, terminal)}\nPress Ctrl+C to stop.`);
  if (!hasEvents(home)) {
    io.out(`\nNo agent data yet in ${home}.\n  See it with fake data:      zenarch demo\n  Connect Claude Code:        zenarch setup`);
  }
  if (open) openBrowser(running.server.startUrl);
  return new Promise<number>((resolve) => {
    let stopped = false;
    const stop = (wanted: boolean): void => {
      if (stopped) return;
      stopped = true;
      unguard();
      removeServerFile(home, process.pid);
      void running.stop(wanted).then(() => resolve(0));
    };
    process.once("SIGINT", () => stop(true));
    process.once("SIGTERM", () => stop(true));
    whenAskedToStop((wanted) => {
      setTimeout(() => process.exit(0), LIMITS.stopMs).unref(); // a slow close never keeps it alive
      stop(wanted);
    });
  });
}
