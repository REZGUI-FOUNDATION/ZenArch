// Restore a backup (task P4-047, design docs/design/P4-007-backup-forget.md).
// Order: read backup.json, check every file's sha256 and size (any mismatch: refuse, nothing changed);
// refuse while ZenArch runs (server.json in the home); move the current home aside to
// <home>.before-restore-<stamp> (never deleted by ZenArch); copy the backup in; bring back this PC's
// gateway keys (*.key, never in a backup) from the old home; audit the restore. The index rebuilds itself.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { BACKUP_FILE, type BackupManifest, stamp } from "./backup.ts";

const SAFE = /^(?!.*(^|\/)\.\.?(\/|$))[^\\:\0]+$/;
const Manifest = z.object({ v: z.literal(1), createdAt: z.string(), files: z.array(z.object({ path: z.string().regex(SAFE), sha256: z.string().regex(/^[0-9a-f]{64}$/), size: z.number().int().min(0) })) });

/** The manifest of a backup folder after every file was checked; throws with the first problem. */
export function checkBackup(folder: string): BackupManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path.join(folder, BACKUP_FILE), "utf8"));
  } catch {
    throw new Error(`not a ZenArch backup (no readable ${BACKUP_FILE}): ${folder}`);
  }
  const parsed = Manifest.safeParse(raw);
  if (!parsed.success) throw new Error(`${BACKUP_FILE} is not valid: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  for (const f of parsed.data.files) {
    const file = path.join(folder, ...f.path.split("/"));
    if (!existsSync(file)) throw new Error(`missing in the backup: ${f.path}`);
    const data = readFileSync(file);
    if (data.length !== f.size || createHash("sha256").update(data).digest("hex") !== f.sha256) throw new Error(`changed since the backup: ${f.path}`);
  }
  return parsed.data as BackupManifest;
}

/** Restore `folder` into `home`. Returns where the old home went (undefined when there was none). */
export function restoreHome(folder: string, home: string, now: Date = new Date()): { aside?: string; files: number } {
  const manifest = checkBackup(folder);
  const root = path.resolve(home);
  if (existsSync(path.join(root, "server.json"))) throw new Error("ZenArch is running (server.json): stop it first; if it is not running, remove server.json");
  let aside: string | undefined;
  if (existsSync(root)) {
    aside = `${root}.before-restore-${stamp(now)}`;
    renameSync(root, aside);
  }
  mkdirSync(root, { recursive: true, mode: 0o700 });
  for (const f of manifest.files) {
    const to = path.join(root, ...f.path.split("/"));
    mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    copyFileSync(path.join(folder, ...f.path.split("/")), to);
  }
  if (aside !== undefined) for (const name of readdirSync(aside)) if (name.endsWith(".key")) copyFileSync(path.join(aside, name), path.join(root, name));
  new AuditLog(root).append({ actor: "human", action: "backup.restore", detail: { createdAt: manifest.createdAt, files: manifest.files.length, keptAside: aside !== undefined } }, { at: now });
  return { ...(aside !== undefined ? { aside } : {}), files: manifest.files.length };
}
