// zenarch demo: serve fake sessions and a fake company with a live writer, so every screen state can be
// seen with no real agents (part 1.10, #104). It never reads or writes the real data home.
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isWithin, zenarchHome } from "../core/paths.ts";
import { serve } from "../server/serve.ts";
import { DEMO_MARKER, seedDemoHome, startDemoWriter } from "../demo/writer.ts";
import type { Io } from "./main.ts";
import { openBrowser } from "./open.ts";

const USAGE = "Usage: zenarch demo [--port <n>] [--home <dir>] [--no-writer] [--no-open]";

function hasEvents(home: string): boolean {
  const dir = path.join(home, "events");
  return existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".jsonl"));
}

/** Resolves only after Ctrl+C (or SIGTERM) has stopped the writer and the server. */
export async function runDemo(args: string[], io: Io): Promise<number> {
  let port: number | undefined;
  let home = path.join(tmpdir(), "zenarch-demo");
  let writer = true;
  let open = true;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--port" && args[i + 1] !== undefined) port = Number(args[++i]);
    else if (a === "--home" && args[i + 1] !== undefined) home = path.resolve(args[++i]!);
    else if (a === "--no-writer") writer = false;
    else if (a === "--no-open") open = false;
    else {
      io.err(USAGE);
      return 2;
    }
  }
  if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536)) {
    io.err(USAGE);
    return 2;
  }
  const real = zenarchHome();
  if (isWithin(real, home) || isWithin(home, real)) {
    io.err(`Refusing to use ${home}: it is, or contains, your real ZenArch data (${real}). Pick another --home.`);
    return 2;
  }
  if (existsSync(home) && !existsSync(path.join(home, DEMO_MARKER)) && readdirSync(home).length > 0) {
    io.err(`Refusing to use ${home}: it is not empty and has no ${DEMO_MARKER} marker, so it is not a demo folder.`);
    return 2;
  }
  mkdirSync(home, { recursive: true, mode: 0o700 });
  if (!hasEvents(home)) seedDemoHome(home, new Date());
  const projectsDir = path.join(home, "demo-projects");
  mkdirSync(projectsDir, { recursive: true });
  const running = await serve({ home, port: port ?? 3701, paperclip: false, projectsDir });
  const live = writer ? startDemoWriter(home) : undefined;
  io.out(`DEMO DATA - nothing here is real\nOpen this once:\n  ${running.server.startUrl}\nPress Ctrl+C to stop.`);
  if (open) openBrowser(running.server.startUrl);
  return new Promise<number>((resolve) => {
    const stop = (): void => {
      live?.stop();
      void running.stop().then(() => resolve(0));
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}
