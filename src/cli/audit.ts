// zenarch audit verify: check the hash chain of the audit log, read only (task P4-024, design docs/design/P4-003-audit-verify.md).
// Exit 0 when the chain holds (prints the count and the head), 1 when it is broken (prints the day file,
// the line and the reason), 2 for a usage error, 3 when the chain holds across an explained break (P6-097). It never repairs or rewrites the log.
import path from "node:path";
import { AuditLog } from "../core/audit.ts";
import { zenarchHome } from "../core/paths.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch audit verify [--json] [--home <dir>] [--head <seq>:<hash, 12 hex or more>]";
const HEAD = /^(\d+):([0-9a-f]{12,64})$/;

export function runAudit(args: string[], io: Io): number {
  const [verb, ...rest] = args;
  let json = false;
  let home: string | undefined;
  let want: { seq: number; prefix: string } | undefined;
  let bad = verb !== "verify";
  for (let i = 0; i < rest.length && !bad; i++) {
    const a = rest[i]!;
    if (a === "--json") json = true;
    else if (a === "--home" && rest[i + 1] !== undefined) home = path.resolve(rest[++i]!);
    else if (a === "--head" && HEAD.test(rest[i + 1] ?? "")) {
      const m = HEAD.exec(rest[++i]!)!;
      want = { seq: Number(m[1]), prefix: m[2]! };
    } else bad = true;
  }
  if (bad) {
    io.err(USAGE);
    return 2;
  }
  const log = new AuditLog(home ?? zenarchHome());
  let result = log.verify();
  // The chain alone cannot see lines cut from the end; a head the user kept from an earlier run can.
  if (result.ok && want && !(log.hashAt(want.seq) ?? "").startsWith(want.prefix)) {
    result = { ok: false, count: result.count, day: "-", line: 0, reason: `cut or changed at or before seq ${want.seq}` };
  }
  const head = result.ok ? log.head() : undefined;
  if (json) {
    io.out(JSON.stringify(head ? { ...result, head } : result, null, 2));
  } else if (result.ok && result.breaks !== undefined) {
    io.out(`holds across ${result.breaks.length} explained ${result.breaks.length === 1 ? "break" : "breaks"}: ${result.count} entries${head ? `, head ${head.seq}:${head.hash.slice(0, 12)}` : ""}`);
    for (const b of result.breaks) {
      io.out(`  audit/${b.file} line ${b.line}: ${b.reason}`);
      io.out(b.kind === "clock" ? `    last entry before: ${b.last}, first entry after: ${b.at}` : "    the damaged line is kept as it is; the chain goes on from the last good entry");
      io.out(`    old file, sha256 ${b.sha256} (the same as when ZenArch recorded it)`);
      io.out(`    new file audit/${b.segment}, first entry ${b.entry}`);
    }
  } else if (result.ok) {
    io.out(`ok: ${result.count} ${result.count === 1 ? "entry" : "entries"}${head ? `, head ${head.seq}:${head.hash.slice(0, 12)}` : ""}`);
  } else {
    const where = result.line > 0 ? `audit/${result.day}.jsonl line ${result.line}: ` : "";
    io.out(`broken: ${where}${result.reason} (${result.count} entries checked)`);
  }
  return !result.ok ? 1 : result.breaks === undefined ? 0 : 3;
}
