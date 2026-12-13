// Start the ZenArch server on 127.0.0.1 (read only, part 1.8).
// Usage: node scripts/serve.ts [--port <n>] [--no-paperclip]
// Prints the start URL once: open it in your browser; it swaps the token for a cookie.
import { ensureHome, zenarchHome } from "../src/core/paths.ts";
import { serve } from "../src/server/serve.ts";

const args = process.argv.slice(2);
const portAt = args.indexOf("--port");
const port = portAt >= 0 ? Number(args[portAt + 1]) : undefined;
if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536)) {
  console.error("Usage: node scripts/serve.ts [--port <n>] [--no-paperclip]");
  process.exit(2);
}
const running = await serve({ home: ensureHome(zenarchHome()), ...(port === undefined ? {} : { port }), paperclip: !args.includes("--no-paperclip") });
console.log(`ZenArch is running (read only). Open this once:\n  ${running.server.startUrl}\nPress Ctrl+C to stop.`);
const stop = (): void => void running.stop().then(() => process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
