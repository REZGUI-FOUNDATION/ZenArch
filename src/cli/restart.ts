// zenarch restart (P6-133): stop the background server and start it again on the same port and data home, with
// the guardian if it ran with one. It uses the two doors that exist: `zenarch stop` (the guardian's pipe, else the
// process in server.json) and the normal start. The server's own POST /api/restart is for the Health page button;
// the command does not use it, because a frozen server or the safe page cannot answer it, and an older version has
// no such route. The open browser tab stays signed in: the new server gets the token of the old one.
// Never two servers: a start only follows a stop that was seen, on the port that was just freed. No browser tab opens.
import { codeLine } from "../core/problems.ts";
import { guardianAlive } from "../core/guardian-lock.ts";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { TOKEN_ENV } from "../server/serve.ts";
import { findRunning, readServerFile, type ServerInfo } from "../server/server-file.ts";
import { runStart, runStop } from "./background.ts";
import type { Io } from "./main.ts";

export interface RestartDeps {
  find(home: string): Promise<ServerInfo | undefined>;
  /** True when a guardian holds this data home. */
  guarded(home: string): Promise<boolean>;
  /** `zenarch stop`: the code it returns, and what it printed. */
  stop(): Promise<{ code: number; err: string[] }>;
  /** `zenarch --no-open ...`: the start, with its own lines. */
  start(args: string[], io: Io): Promise<number>;
}

const realDeps: RestartDeps = {
  find: (home) => findRunning(home),
  guarded: guardianAlive,
  stop: async () => {
    const err: string[] = [];
    const code = await runStop([], { out: () => undefined, err: (s) => void err.push(s) });
    return { code, err };
  },
  start: (args, io) => runStart(args, io),
};

export async function runRestart(args: string[], io: Io, deps: RestartDeps = realDeps): Promise<number> {
  if (args.length > 0) {
    io.err("Usage: zenarch restart");
    return 2;
  }
  const home = ensureHome(zenarchHome());
  const info = readServerFile(home);
  const running = (await deps.find(home)) !== undefined;
  const guarded = await deps.guarded(home);
  const startArgs = ["--no-open"];
  if (running || guarded) {
    // The same port, so the open page finds it again; the guardian only if one watched it.
    if (info !== undefined) startArgs.push("--port", String(info.port));
    if (!guarded) startArgs.push("--no-guardian");
    const stopped = await deps.stop();
    if (stopped.code !== 0) {
      for (const line of stopped.err) io.err(line);
      io.err("ZenArch was not restarted: the running server could not be stopped.");
      io.err(codeLine("ZEN-SERVE-05", "zenarch stop"));
      return 1;
    }
    if ((await deps.find(home)) !== undefined) {
      io.err("ZenArch was not restarted: a server still answers after the stop, so a second one would clash with it.");
      io.err(codeLine("ZEN-SERVE-05", "zenarch stop"));
      return 1;
    }
    io.out("Stopped. Starting ZenArch again.");
  } else {
    io.out("ZenArch was not running. Starting it.");
  }
  // The token of the old server goes to the new one (same hand-over as an update), so a page that is open keeps working.
  const kept = process.env[TOKEN_ENV];
  if (info !== undefined) process.env[TOKEN_ENV] = info.token;
  try {
    const code = await deps.start(startArgs, io);
    if (code !== 0) io.err(running || guarded ? "The old server is stopped and the new one did not start. Fix the cause in the log, then run: zenarch" : "Fix the cause in the log, then run: zenarch");
    if (code !== 0) io.err(codeLine("ZEN-SERVE-03", "zenarch"));
    return code === 0 ? 0 : 1;
  } finally {
    if (kept === undefined) delete process.env[TOKEN_ENV];
    else process.env[TOKEN_ENV] = kept;
  }
}
