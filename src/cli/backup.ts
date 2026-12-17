// zenarch backup <folder> and zenarch restore <backup folder> --yes (task P4-048, docs/design/P4-007-backup-forget.md).
// backup only reads the data home; restore shows what it would do and writes only with --yes.
import { codeLine } from "../core/problems.ts";
import { existsSync } from "node:fs";
import path from "node:path";
import { backupHome } from "../core/backup.ts";
import { zenarchHome } from "../core/paths.ts";
import { checkBackup, restoreHome } from "../core/restore.ts";
import type { Io } from "./main.ts";
import { terminalWaiter, type Waiter } from "./waiting.ts";

function parse(args: string[], allowYes: boolean): { target?: string; home: string; yes: boolean } | undefined {
  let target: string | undefined;
  let home: string | undefined;
  let yes = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--yes" && allowYes) yes = true;
    else if (a === "--home" && args[i + 1] !== undefined) home = path.resolve(args[++i]!);
    else if (!a.startsWith("--") && target === undefined) target = path.resolve(a);
    else return undefined;
  }
  return target === undefined ? undefined : { target, home: home ?? zenarchHome(), yes };
}

export function runBackup(args: string[], io: Io, waiter: Waiter = terminalWaiter()): number {
  const p = parse(args, false);
  if (p === undefined) {
    io.err("Usage: zenarch backup <folder> [--home <dir>]");
    return 2;
  }
  if (!existsSync(p.home)) {
    io.err(`No ZenArch data at ${p.home}.`);
    io.err(codeLine("ZEN-BACKUP-01", "zenarch doctor"));
    return 1;
  }
  try {
    // The copy blocks this process, so the line is drawn once and cleared after.
    const end = waiter.start("Copying the data home", undefined, { still: true });
    let done: ReturnType<typeof backupHome>;
    try {
      done = backupHome(p.home, p.target!);
    } finally {
      end();
    }
    const { folder, manifest } = done;
    io.out(`Backup written: ${folder} (${manifest.files.length} files). Keys, the index and the server token are left out.`);
    return 0;
  } catch (e) {
    io.err(`Backup failed: ${(e as Error).message}`);
    io.err(codeLine("ZEN-BACKUP-01", "zenarch doctor"));
    return 1;
  }
}

export function runRestore(args: string[], io: Io): number {
  const p = parse(args, true);
  if (p === undefined) {
    io.err("Usage: zenarch restore <backup folder> [--yes] [--home <dir>]");
    return 2;
  }
  let checked = false;
  try {
    const manifest = checkBackup(p.target!);
    checked = true;
    if (!p.yes) {
      io.out(`Backup of ${manifest.createdAt}: ${manifest.files.length} files, all checked. Restoring moves ${p.home} aside first. Nothing written; run again with --yes.`);
      return 0;
    }
    const r = restoreHome(p.target!, p.home);
    io.out(`Restored ${r.files} files into ${p.home}.${r.aside !== undefined ? ` The previous data is kept in ${r.aside}.` : ""}`);
    return 0;
  } catch (e) {
    io.err(`Restore refused: ${(e as Error).message}`);
    // A backup that did not pass its check is damaged or unsafe; one that passed and still failed is a restore that failed.
    io.err(checked ? codeLine("ZEN-BACKUP-02", "zenarch backup <folder>") : codeLine("ZEN-BACKUP-03", "zenarch backup <folder>"));
    return 1;
  }
}
