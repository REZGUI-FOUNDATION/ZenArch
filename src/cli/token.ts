// zenarch token rotate (P2-121, #333): a new server token. Every browser that has the old cookie is refused at
// once (the running server reads auth-token for each request) and must open the cockpit again with `zenarch`.
// The audit log gets one line, `token.rotate`, with no token in it. The command never prints the token: an agent
// can run it from its own shell, and the source is `agent:cli` as for `zenarch task` (board answer Q6 of phase 3).
import { existsSync } from "node:fs";
import path from "node:path";
import { AuditLog } from "../core/audit.ts";
import { zenarchHome } from "../core/paths.ts";
import { rotateToken } from "../server/server-file.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch token rotate [--home <dir>]";

export function runToken(args: string[], io: Io, now: () => Date = () => new Date()): number {
  const [verb, ...rest] = args;
  const home = rest.length === 2 && rest[0] === "--home" ? path.resolve(rest[1]!) : rest.length === 0 ? zenarchHome() : undefined;
  if (verb !== "rotate" || home === undefined) return (io.err(USAGE), 2);
  if (!existsSync(home)) return (io.err(`No ZenArch data yet at ${home}. Run "zenarch setup" first.`), 1);
  try {
    const { updatedServerFile } = rotateToken(home);
    new AuditLog(home).append({ actor: "agent:cli", action: "token.rotate", detail: { running: updatedServerFile } }, { at: now() });
    io.out(`New token saved. Every browser signed in before is refused now. Run "zenarch" to open the cockpit signed in${updatedServerFile ? "" : " (it is not running now)"}.`);
    return 0;
  } catch (e) {
    io.err(`Error: ${(e as Error).message}`);
    return 1;
  }
}
