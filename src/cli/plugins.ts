// zenarch plugins: check a plugin folder (read only) or accept it into the lock (task P4-020).
// accept shows the report and writes nothing unless --yes is given, like zenarch setup.
import path from "node:path";
import type { CheckReport } from "../core/plugin-check.ts";
import { checkPlugin } from "../core/plugin-check.ts";
import { acceptPlugin, blockers, lockedHash } from "../core/plugin-lock.ts";
import { zenarchHome } from "../core/paths.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch plugins check <folder> [--json] [--home <dir>]\n       zenarch plugins accept <folder> [--yes] [--home <dir>]";
const MARK = { pass: "ok  ", warn: "warn", fail: "FAIL" } as const;

function print(report: CheckReport, io: Io): void {
  io.out(`${report.name ?? "(no name)"} ${report.version ?? ""}`.trim());
  for (const l of report.lines) io.out(`  ${MARK[l.result]}  ${l.item}: ${l.detail}`);
}

export function runPlugins(args: string[], io: Io): number {
  const [verb, ...rest] = args;
  let folder: string | undefined;
  let home: string | undefined;
  let json = false;
  let yes = false;
  let bad = verb !== "check" && verb !== "accept";
  for (let i = 0; i < rest.length && !bad; i++) {
    const a = rest[i]!;
    if (a === "--json" && verb === "check") json = true;
    else if (a === "--yes" && verb === "accept") yes = true;
    else if (a === "--home" && rest[i + 1] !== undefined) home = path.resolve(rest[++i]!);
    else if (!a.startsWith("--") && folder === undefined) folder = a;
    else bad = true;
  }
  if (bad || folder === undefined) {
    io.err(USAGE);
    return 2;
  }
  const dir = home ?? zenarchHome();
  if (verb === "check") {
    const first = checkPlugin(folder);
    const report = first.name ? checkPlugin(folder, lockedHash(dir, first.name)) : first;
    if (json) io.out(JSON.stringify(report, null, 2));
    else print(report, io);
    return report.ok ? 0 : 1;
  }
  const report = checkPlugin(folder);
  print(report, io);
  const reasons = blockers(report);
  if (reasons.length > 0) {
    io.err("Not accepted: fix the failing lines first.");
    return 1;
  }
  if (!yes) {
    io.out("Nothing written. Read the report, then run again with --yes to accept this plugin.");
    return 0;
  }
  const { name, entry } = acceptPlugin(dir, folder);
  io.out(`Accepted ${name} ${entry.version} (${entry.treeHash.slice(0, 12)}).`);
  return 0;
}
