// zenarch telegram token [--remove]: set the Telegram bot token from standard input (task P6-023), as
// `zenarch openclaw secret` does for the gateway. The token is read from stdin so it is never in the shell
// history or the process list; it is kept owner-only in the ZenArch home, and never printed or logged.
import { readTelegramToken, setTelegramToken } from "../adapters/telegram/token.ts";
import { ensureHome, zenarchHome } from "../core/paths.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch telegram token [--remove]   (the token from BotFather is read from standard input)";

async function firstLine(input: NodeJS.ReadableStream): Promise<string> {
  let text = "";
  for await (const chunk of input) {
    text += String(chunk);
    if (text.includes("\n")) break;
  }
  return text.split(/\r?\n/)[0] ?? "";
}

export async function runTelegram(args: string[], io: Io, input: NodeJS.ReadableStream = process.stdin, home: string = zenarchHome()): Promise<number> {
  const remove = args.length === 2 && args[1] === "--remove";
  if (args[0] !== "token" || (args.length !== 1 && !remove)) return (io.err(USAGE), 2);
  try {
    ensureHome(home);
    if (remove) {
      setTelegramToken(home, { kind: "human" }, undefined);
      io.out("Telegram bot token removed. The channel is off.");
      return 0;
    }
    if (process.stdin.isTTY && input === process.stdin) io.out("Paste the bot token from BotFather, then press Enter:");
    setTelegramToken(home, { kind: "human" }, await firstLine(input));
    io.out(`Telegram bot token saved (owner-only, never logged). ${readTelegramToken(home) === undefined ? "" : "Pair a chat: send it the code shown in Settings, Phone."}`.trim());
    return 0;
  } catch (e) {
    io.err(`Error: ${(e as Error).message}`);
    return 1;
  }
}
