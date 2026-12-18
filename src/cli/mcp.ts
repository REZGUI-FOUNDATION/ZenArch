// zenarch mcp: read-only MCP server over stdio (part 2 of #104). Does not create the home.
// `--permission` serves only the permission tool of a headless Claude run (src/mcp/permission.ts); the run starts it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { zenarchHome } from "../core/paths.ts";
import { channelPump, channelSession } from "../mcp/channel.ts";
import { contextFromEnv, permissionTools } from "../mcp/permission.ts";
import { makeTools } from "../mcp/tools.ts";
import { serveStdio } from "../mcp/stdio.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch mcp [--home <dir>] [--permission]";

export async function runMcp(args: string[], io: Io): Promise<number> {
  let home: string | undefined;
  let permission = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--home" && args[i + 1] !== undefined) home = path.resolve(args[++i]!);
    else if (args[i] === "--permission") permission = true;
    else {
      io.err(USAGE);
      return 2;
    }
  }
  const file = new URL("../../package.json", import.meta.url);
  const version = (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version;
  const root = home ?? zenarchHome();
  if (permission) {
    await serveStdio(permissionTools(contextFromEnv(root), version));
    return 0;
  }
  const session = channelSession();
  if (session === undefined) await serveStdio(makeTools(root, version));
  else await serveStdio(makeTools(root, version, session), process.stdin, process.stdout, channelPump(root, session));
  return 0;
}
