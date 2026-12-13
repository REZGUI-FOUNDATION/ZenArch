// zenarch serve: start the ZenArch server on 127.0.0.1, read only (part 1.10, #104).
// Prints the start URL once: open it in your browser; it swaps the token for a cookie.
// `zenarch` with no command runs this with --open (#111).
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { serve, TOKEN_ENV } from "../server/serve.ts";
import { hasEvents } from "./doctor.ts";
import { version, type Io } from "./main.ts";
import { openBrowser } from "./open.ts";

const USAGE = "Usage: zenarch [serve] [--port <n>] [--no-paperclip] [--open | --no-open]";

/** Resolves only after Ctrl+C (or SIGTERM) has stopped the server. */
export async function runServe(args: string[], io: Io): Promise<number> {
  let port: number | undefined;
  let open = false;
  let paperclip = true;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--port" && args[i + 1] !== undefined) port = Number(args[++i]);
    else if (a === "--no-paperclip") paperclip = false;
    else if (a === "--open") open = true;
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
  const home = ensureHome(zenarchHome());
  const token = process.env[TOKEN_ENV];
  const running = await serve({ home, ...(port === undefined ? {} : { port }), paperclip, currentVersion: version(), ...(token !== undefined && /^[\w-]{32,}$/.test(token) ? { token } : {}) });
  io.out(`ZenArch is running (read only). Open this once:\n  ${running.server.startUrl}\nPress Ctrl+C to stop.`);
  if (!hasEvents(home)) {
    io.out(`\nNo agent data yet in ${home}.\n  See it with fake data:      zenarch demo\n  Connect Claude Code:        zenarch setup`);
  }
  if (open) openBrowser(running.server.startUrl);
  return new Promise<number>((resolve) => {
    const stop = (): void => void running.stop().then(() => resolve(0));
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}
