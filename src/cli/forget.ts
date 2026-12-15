// zenarch forget <session id> --yes: forget one session's data (task P4-050, docs/design/P4-007-backup-forget.md).
// Without --yes it only says what it would remove. The audit log keeps that the forget happened.
import path from "node:path";
import { isValidSessionId } from "../core/chat.ts";
import { forgetSession } from "../core/forget.ts";
import { zenarchHome } from "../core/paths.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch forget <session id> [--yes] [--home <dir>]";

export function runForget(args: string[], io: Io): number {
  let id: string | undefined;
  let home: string | undefined;
  let yes = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--yes") yes = true;
    else if (a === "--home" && args[i + 1] !== undefined) home = path.resolve(args[++i]!);
    else if (!a.startsWith("--") && id === undefined) id = a;
    else id = "\0";
  }
  if (!isValidSessionId(id)) {
    io.err(USAGE);
    return 2;
  }
  if (!yes) {
    io.out(`Would remove every journal line, chat, upload, decision and status file of session ${id}, and rebuild the index. The audit log keeps that it was forgotten. Nothing written; run again with --yes.`);
    return 0;
  }
  const r = forgetSession(home ?? zenarchHome(), id);
  io.out(`Forgot session ${id}: ${r.journalLines} journal lines and ${r.files} files or folders removed.`);
  return 0;
}
