// zenarch halt and zenarch resume (P2-052, board decision docs/design/P2-decisions.md section 2).
// Both work on <home>/control/halt.json through core/halt.ts, so they need no server: the hooks and the server
// read that one file. `halt` takes effect at once and denies every pending request. An agent can run
// `zenarch` from its own shell and the command line cannot prove who typed it (board answer Q6 of phase 3),
// so the source is always `agent:cli`, as in `zenarch task`. Anyone may halt; resume is for the human only, so
// from the command line it is always refused and audited (`halt.refused`): the human resumes from the
// cockpit's Resume button (a request from a shell to /api/resume is deny case D3).
import { existsSync } from "node:fs";
import path from "node:path";
import { halt, readHalt, resume, ResumeRefused } from "../core/halt.ts";
import { zenarchHome } from "../core/paths.ts";
import { CLI_SOURCE } from "./task.ts";
import type { Io } from "./main.ts";

const USAGE = ["Usage: zenarch halt [--home <dir>]", "       zenarch resume [--home <dir>]"].join("\n");

function homeOf(args: string[]): string | undefined {
  if (args.length === 0) return zenarchHome();
  if (args.length === 2 && args[0] === "--home") return path.resolve(args[1]!);
  return undefined;
}

export function runHalt(args: string[], io: Io, now: () => Date = () => new Date()): number {
  const home = homeOf(args);
  if (home === undefined) return (io.err(USAGE), 2);
  if (!existsSync(home)) return (io.err(`No ZenArch data yet at ${home}. Run "zenarch setup" first.`), 1);
  try {
    const { denied, already } = halt(home, CLI_SOURCE, now());
    io.out(`${already ? "Already stopped" : "Stopped"}: every new action is denied. ${denied} pending ${denied === 1 ? "request" : "requests"} denied. Resume from the cockpit.`);
    return 0;
  } catch (e) {
    io.err(`Error: ${(e as Error).message}`);
    return 1;
  }
}

export function runResume(args: string[], io: Io, now: () => Date = () => new Date()): number {
  const home = homeOf(args);
  if (home === undefined) return (io.err(USAGE), 2);
  if (!existsSync(home)) return (io.err(`No ZenArch data yet at ${home}. Run "zenarch setup" first.`), 1);
  try {
    resume(home, CLI_SOURCE, now());
    return 0;
  } catch (e) {
    if (!(e instanceof ResumeRefused)) return (io.err(`Error: ${(e as Error).message}`), 1);
    io.err(`Refused: only the human resumes, and the command line cannot prove who typed it. Use the Resume button in the cockpit.${readHalt(home).halted ? "" : " (ZenArch is not stopped.)"}`);
    return 1;
  }
}
