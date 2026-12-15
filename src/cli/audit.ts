// zenarch audit verify: check the hash chain of the audit log, read only (task P4-024, design docs/design/P4-003-audit-verify.md).
// Exit 0 when the chain holds (prints the count and the head), 1 when it is broken (prints the day file,
// the line and the reason), 2 for a usage error. It never repairs or rewrites the log.
import path from "node:path";
import { AuditLog } from "../core/audit.ts";
import { zenarchHome } from "../core/paths.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch audit verify [--json] [--home <dir>]";

export function runAudit(args: string[], io: Io): number {
  const [verb, ...rest] = args;
  let json = false;
  let home: string | undefined;
  let bad = verb !== "verify";
  for (let i = 0; i < rest.length && !bad; i++) {
    const a = rest[i]!;
    if (a === "--json") json = true;
    else if (a === "--home" && rest[i + 1] !== undefined) home = path.resolve(rest[++i]!);
    else bad = true;
  }
  if (bad) {
    io.err(USAGE);
    return 2;
  }
  const log = new AuditLog(home ?? zenarchHome());
  const result = log.verify();
  const head = result.ok ? log.head() : undefined;
  if (json) {
    io.out(JSON.stringify(head ? { ...result, head } : result, null, 2));
  } else if (result.ok) {
    io.out(`ok: ${result.count} ${result.count === 1 ? "entry" : "entries"}${head ? `, head ${head.seq}:${head.hash.slice(0, 12)}` : ""}`);
  } else {
    io.out(`broken: audit/${result.day}.jsonl line ${result.line}: ${result.reason} (${result.count} entries checked before it)`);
  }
  return result.ok ? 0 : 1;
}
