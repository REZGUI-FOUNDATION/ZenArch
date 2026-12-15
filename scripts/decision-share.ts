// The share of permission requests answered from ZenArch over the last days (P2-045), from the journal and
// the audit log of the data home. Read only. A number anyone can regenerate (AGENTS.md rule 11).
// Usage: node scripts/decision-share.ts [--days <n>] [--home <dir>] [--json]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { AuditEntry } from "../src/core/audit.ts";
import { decisionShare } from "../src/core/decision-share.ts";
import { splitLines, utcDay } from "../src/core/journal.ts";
import { resolveInside, zenarchHome } from "../src/core/paths.ts";
import { recordsSince } from "../src/server/source.ts";

const USAGE = "Usage: node scripts/decision-share.ts [--days <n>] [--home <dir>] [--json]";

let days = 7;
let home = zenarchHome();
let json = false;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--days" && args[i + 1] !== undefined) days = Number(args[++i]);
  else if (args[i] === "--home" && args[i + 1] !== undefined) home = args[++i]!;
  else if (args[i] === "--json") json = true;
  else {
    console.error(USAGE);
    process.exit(2);
  }
}
if (!(Number.isInteger(days) && days >= 1 && days <= 366)) {
  console.error(USAGE);
  process.exit(2);
}

/** Audit entries of the days that overlap [from, to]; lines that do not parse are skipped (`zenarch` checks the chain). */
function auditSince(from: Date, to: Date): AuditEntry[] {
  const dir = resolveInside(home, "audit");
  if (!existsSync(dir)) return [];
  const out: AuditEntry[] = [];
  for (const name of readdirSync(dir).sort()) {
    const day = /^(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name)?.[1];
    if (day === undefined || day < utcDay(from) || day > utcDay(to)) continue;
    for (const line of splitLines(readFileSync(resolveInside(home, `audit/${name}`), "utf8")).lines) {
      try {
        out.push(JSON.parse(line) as AuditEntry);
      } catch {
        // a bad line
      }
    }
  }
  return out;
}

const to = new Date();
const from = new Date(to.getTime() - days * 86_400_000);
const share = decisionShare(recordsSince(home, from, to), auditSince(from, to), from, to);
if (json) console.log(JSON.stringify(share, null, 2));
else {
  console.log(`Permission requests answered from ZenArch, ${share.from} to ${share.to}`);
  console.log(`- requests recorded: ${share.requests}`);
  console.log(`- answered from ZenArch: ${share.answered} (${share.allowed} allowed, ${share.denied} denied)`);
  console.log(`- share: ${share.sharePct === null ? "no request in this window" : `${share.sharePct}%`}`);
}
