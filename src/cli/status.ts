// zenarch status: print the situation report from the data home, read only (part 1.10, #104).
import { existsSync } from "node:fs";
import path from "node:path";
import { zenarchHome } from "../core/paths.ts";
import { sitrepMarkdown } from "../core/sitrep.ts";
import { currentSitrep } from "../server/source.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch status [--json] [--home <dir>]";

export function runStatus(args: string[], io: Io): number {
  let json = false;
  let home: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--json") json = true;
    else if (a === "--home" && args[i + 1] !== undefined) home = path.resolve(args[++i]!);
    else {
      io.err(USAGE);
      return 2;
    }
  }
  const dir = home ?? zenarchHome();
  if (!existsSync(dir)) {
    io.err(`No ZenArch data yet at ${dir}. Try "zenarch demo", or connect Claude Code with "zenarch setup".`);
    return 1;
  }
  const sitrep = currentSitrep(dir);
  io.out(json ? JSON.stringify(sitrep, null, 2) : sitrepMarkdown(sitrep));
  return 0;
}
