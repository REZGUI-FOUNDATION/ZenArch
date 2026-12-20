// The plugin lock (task P4-020, design docs/design/P4-002-plugin-check.md): what the human accepted.
// One control-state document, <home>/control/plugin-lock.json (P3-007: never rebuilt from the journal).
// Per plugin: its version, folder, tree hash, license and when it was accepted. Only acceptPlugin()
// writes it, after a check report with no failing line other than the tree line; each accept is audited.
// Rollback (P4-022): accept keeps a copy of the accepted folder under <home>/plugins/accepted/ and the line
// it replaced as `previous`. rollbackPlugin() points the lock back at that previous copy; the user's own
// folder is never touched. One previous version is kept per plugin.

import { cpSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { readDoc, writeDoc } from "./control.ts";
import { type CheckReport, checkPlugin } from "./plugin-check.ts";
import { resolveInside } from "./paths.ts";
import { treeHash } from "./plugin-tree.ts";

export const LOCK_DOC = "plugin-lock";

const Base = z.object({ version: z.string(), folder: z.string(), treeHash: z.string().regex(/^[0-9a-f]{64}$/), license: z.string(), acceptedAt: z.string(), copy: z.string().optional() });
const Entry = Base.extend({ previous: Base.optional() });
const Lock = z.object({ v: z.literal(1), plugins: z.record(z.string(), Entry) });
export type LockEntry = z.infer<typeof Entry>;
export type PluginLock = z.infer<typeof Lock>;

/** The lock, or an empty one when the file is missing. A damaged lock throws: nothing loads on a guess. */
export function readLock(home: string): PluginLock {
  const raw = readDoc(home, LOCK_DOC);
  if (raw === undefined) return { v: 1, plugins: {} };
  const parsed = Lock.safeParse(raw);
  if (!parsed.success) throw new Error(`the plugin lock is damaged: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return parsed.data;
}

/** The accepted tree hash of a plugin, if it was ever accepted. */
export function lockedHash(home: string, name: string): string | undefined {
  return readLock(home).plugins[name]?.treeHash;
}

/** Why a report cannot be accepted: every failing line except the tree line (accepting a change is the point). */
export function blockers(report: CheckReport): string[] {
  return report.lines.filter((l) => l.result === "fail" && l.item !== "tree").map((l) => `${l.item}: ${l.detail}`);
}

/** Check the folder again and write its lock line. Throws with the reasons when it cannot be accepted. */
export function acceptPlugin(home: string, dir: string, now: Date = new Date()): { name: string; entry: LockEntry; report: CheckReport } {
  const folder = path.resolve(dir);
  const report = checkPlugin(folder);
  const reasons = blockers(report);
  if (reasons.length > 0 || !report.name || !report.version || !report.treeHash) throw new Error(`cannot accept: ${reasons.join("; ") || "no manifest"}`);
  const lock = readLock(home);
  const license = report.license ?? "";
  const before = lock.plugins[report.name];
  const copy = keepCopy(home, folder, report.name, report.treeHash);
  const entry: LockEntry = { version: report.version, folder, treeHash: report.treeHash, license, acceptedAt: now.toISOString(), copy };
  if (before) {
    const { previous: dropped, ...kept } = before;
    if (dropped?.copy && dropped.copy !== copy && dropped.copy !== kept.copy) rmSync(dropped.copy, { recursive: true, force: true });
    entry.previous = kept;
  }
  lock.plugins[report.name] = entry;
  writeDoc(home, LOCK_DOC, lock);
  new AuditLog(home).append({ actor: "human", action: "plugin.accept", target: report.name, detail: { version: entry.version, treeHash: entry.treeHash, ...(before ? { previous: before.treeHash } : {}) } }, { at: now });
  return { name: report.name, entry, report };
}

// Copy the accepted folder (without its top .git) to <home>/plugins/accepted/<name>-<hash 12>/; reused when it exists.
// Only the top .git is left out, as in treeHash: a nested .git is part of the hash, so the copy keeps it (#783).
function keepCopy(home: string, folder: string, name: string, hash: string): string {
  const target = resolveInside(home, `plugins/accepted/${name.replace(/[^a-z0-9.-]/g, "_")}-${hash.slice(0, 12)}`);
  if (!existsSync(target)) cpSync(folder, target, { recursive: true, filter: (src) => path.relative(folder, src) !== ".git" });
  return target;
}

/** Point the lock back at the previous accepted version, from its kept copy. Throws when there is none. */
export function rollbackPlugin(home: string, name: string, now: Date = new Date()): LockEntry {
  const lock = readLock(home);
  const current = lock.plugins[name];
  const previous = current?.previous;
  if (!current || !previous?.copy) throw new Error(`no previous version of "${name}" to roll back to`);
  if (!existsSync(previous.copy) || treeHash(previous.copy).hash !== previous.treeHash) throw new Error(`the kept copy of "${name}" ${previous.version} is missing or changed`);
  const entry: LockEntry = { ...previous, folder: previous.copy };
  lock.plugins[name] = entry;
  writeDoc(home, LOCK_DOC, lock);
  new AuditLog(home).append({ actor: "human", action: "plugin.rollback", target: name, detail: { from: current.version, to: previous.version, treeHash: previous.treeHash } }, { at: now });
  return entry;
}
