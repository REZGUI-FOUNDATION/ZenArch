// zenarch serve: start the ZenArch server on 127.0.0.1, read only (part 1.10, #104).
// Prints the start URL once: open it in your browser; it swaps the token for a cookie.
import { ensureHome, zenarchHome } from "../core/paths.ts";
import { serve } from "../server/serve.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch serve [--port <n>] [--no-paperclip]";

/** Resolves only after Ctrl+C (or SIGTERM) has stopped the server. */
export async function runServe(args: string[], io: Io): Promise<number> {
  const portAt = args.indexOf("--port");
  const port = portAt >= 0 ? Number(args[portAt + 1]) : undefined;
  if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536)) {
    io.err(USAGE);
    return 2;
  }
  const running = await serve({ home: ensureHome(zenarchHome()), ...(port === undefined ? {} : { port }), paperclip: !args.includes("--no-paperclip") });
  io.out(`ZenArch is running (read only). Open this once:\n  ${running.server.startUrl}\nPress Ctrl+C to stop.`);
  return new Promise<number>((resolve) => {
    const stop = (): void => void running.stop().then(() => resolve(0));
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}
