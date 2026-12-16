// The share of permission requests answered from ZenArch over the last days (P2-045), from the journal and
// the audit log of the data home. Read only. A number anyone can regenerate (AGENTS.md rule 11).
// Usage: node scripts/decision-share.ts [--days <n>] [--home <dir>] [--json]
import { auditBetween } from "../src/core/audit-read.ts";
import { decisionShare } from "../src/core/decision-share.ts";
import { zenarchHome } from "../src/core/paths.ts";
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

const to = new Date();
const from = new Date(to.getTime() - days * 86_400_000);
const share = decisionShare(recordsSince(home, from, to), auditBetween(home, from, to), from, to);
if (json) console.log(JSON.stringify(share, null, 2));
else {
  console.log(`Permission requests answered from ZenArch, ${share.from} to ${share.to}`);
  console.log(`- requests recorded: ${share.requests}`);
  console.log(`- answered from ZenArch: ${share.answered} (${share.allowed} allowed, ${share.denied} denied)`);
  console.log(`- share: ${share.sharePct === null ? "no request in this window" : `${share.sharePct}%`}`);
}
