// zenarch openclaw secret [--remove] (task P5-048, docs/openclaw.md): set or remove the shared token of an
// OpenClaw gateway in token mode. The token is read from standard input (one line), never from the command
// line, so it stays out of shell history and the process list. Only this command, run by the human, sets it.
import { setGatewaySecret } from "../adapters/openclaw/secret.ts";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch openclaw secret [--remove]   (the token is read from standard input)";

async function firstLine(input: NodeJS.ReadableStream): Promise<string> {
  let text = "";
  for await (const chunk of input) {
    text += String(chunk);
    if (text.includes("\n") || text.length > 600) break;
  }
  return text.split(/\r?\n/)[0] ?? "";
}

export async function runOpenClaw(args: string[], io: Io, input: NodeJS.ReadableStream = process.stdin, home: string = zenarchHome()): Promise<number> {
  const remove = args.length === 2 && args[1] === "--remove";
  if (args[0] !== "secret" || (args.length !== 1 && !remove)) {
    io.err(USAGE);
    return 2;
  }
  try {
    ensureHome(home);
    if (remove) {
      setGatewaySecret(home, { kind: "human" }, undefined);
      io.out("OpenClaw gateway token removed.");
      return 0;
    }
    if (process.stdin.isTTY && input === process.stdin) io.out("Paste the gateway token, then press Enter:");
    setGatewaySecret(home, { kind: "human" }, await firstLine(input));
    io.out("OpenClaw gateway token saved (owner-only, never logged). Start ZenArch with --openclaw <ws://127.0.0.1:port>.");
    return 0;
  } catch (e) {
    io.err(`Error: ${(e as Error).message}`);
    return 1;
  }
}
