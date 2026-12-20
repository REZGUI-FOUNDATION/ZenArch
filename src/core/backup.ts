// Backup of the data home (task P4-046, design docs/design/P4-007-backup-forget.md). Read only for the home.
// A backup is a plain folder, zenarch-backup-<UTC time>/, holding a copy of the home and backup.json:
// the format version, the time, and the sha256 and size of every file. backup.json is written last, so a
// backup without it is incomplete. Left out on purpose:
//   index.db*        the index is rebuilt from the journal
//   *.key            gateway keys stay only in the ZenArch home (AGENTS.md rule 4)
//   server.json, auth-token, *.tmp, *.lock   running state and the server token of this PC
// Links are refused, never followed. Nothing leaves the PC: the user picks the folder.
import { createHash } from "node:crypto";
import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const BACKUP_FILE = "backup.json";
export interface BackupFile { path: string; sha256: string; size: number }
export interface BackupManifest { v: 1; createdAt: string; files: BackupFile[] }

const SKIP_NAMES = new Set(["server.json", "auth-token", BACKUP_FILE]);

/** True for files a backup leaves out. `rel` uses "/" separators. Pure. */
export function skipped(rel: string): boolean {
  const name = rel.split("/").at(-1) ?? "";
  return /^index\.db/.test(rel) || name.endsWith(".key") || name.endsWith(".tmp") || name.endsWith(".lock") || SKIP_NAMES.has(rel);
}

function walk(root: string, rel: string, out: string[]): void {
  for (const name of readdirSync(path.join(root, rel)).sort()) {
    const childRel = rel === "" ? name : `${rel}/${name}`;
    const stat = lstatSync(path.join(root, ...childRel.split("/")));
    if (stat.isSymbolicLink()) throw new Error(`link refused in the data home: ${childRel}`);
    if (stat.isDirectory()) walk(root, childRel, out);
    else if (stat.isFile() && !skipped(childRel)) out.push(childRel);
  }
}

/** The stamp of a backup folder name: 2026-12-15T10-30-00Z. Pure. */
export const stamp = (now: Date): string => now.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/:/g, "-");

/** Copy the home into <destParent>/zenarch-backup-<stamp>/ and return that folder and its manifest. */
export function backupHome(home: string, destParent: string, now: Date = new Date()): { folder: string; manifest: BackupManifest } {
  const root = path.resolve(home);
  const folder = path.join(path.resolve(destParent), `zenarch-backup-${stamp(now)}`);
  const rel = path.relative(root, folder);
  // Outside means `..` or `../...`; a folder named `..bk` inside the home is inside (#785).
  const outside = rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
  if (rel === "" || !outside) throw new Error("the backup folder must be outside the data home");
  // A destination that does not exist yet is made (board 18/12/2026); the backup folder itself must be new.
  mkdirSync(path.dirname(folder), { recursive: true, mode: 0o700 });
  mkdirSync(folder, { recursive: false, mode: 0o700 });
  const list: string[] = [];
  walk(root, "", list);
  const files: BackupFile[] = [];
  for (const p of list) {
    const from = path.join(root, ...p.split("/"));
    const to = path.join(folder, ...p.split("/"));
    mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    copyFileSync(from, to);
    const data = readFileSync(to);
    files.push({ path: p, sha256: createHash("sha256").update(data).digest("hex"), size: data.length });
  }
  const manifest: BackupManifest = { v: 1, createdAt: now.toISOString(), files };
  writeFileSync(path.join(folder, BACKUP_FILE), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
  return { folder, manifest };
}
