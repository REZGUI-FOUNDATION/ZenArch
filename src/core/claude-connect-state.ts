// What ZenArch remembers of its last write to Claude Code's settings, so the undo can be checked (P1-105,
// design docs/design/P1-064-connect-claude-code.md). Only facts: the SHA-256 of the text it wrote, the base
// name of the backup and its SHA-256, and whether a file existed before. Never the settings text, never a path.
import { createHash } from "node:crypto";
import { readDoc, writeDoc } from "./control.ts";

export const CONNECT_STATE_DOC = "claude-connect";
/** What `writeSettings` names a backup: the file name, `.zenarch-backup-`, a stamp, milliseconds and a random suffix. */
export const BACKUP_NAME = /^[A-Za-z0-9_.-]{1,100}\.zenarch-backup-[0-9a-f-]{1,64}$/;
const HEX = /^[0-9a-f]{64}$/;

export type ConnectState =
  | { v: 1; active: true; wrote: string; hadFile: boolean; backup: string | null; backupSha: string | null; at: string }
  | { v: 1; active: false };

export const sha256 = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");

/** The saved state, or undefined when it is missing or does not have the expected shape (fails closed: no undo). */
export function readConnectState(home: string): ConnectState | undefined {
  const d = readDoc(home, CONNECT_STATE_DOC);
  if (typeof d !== "object" || d === null) return undefined;
  const o = d as Record<string, unknown>;
  if (o["v"] !== 1) return undefined;
  if (o["active"] === false) return { v: 1, active: false };
  if (o["active"] !== true || typeof o["wrote"] !== "string" || !HEX.test(o["wrote"]) || typeof o["hadFile"] !== "boolean" || typeof o["at"] !== "string") return undefined;
  const backup = o["backup"];
  const backupSha = o["backupSha"];
  if (o["hadFile"]) {
    if (typeof backup !== "string" || !BACKUP_NAME.test(backup) || typeof backupSha !== "string" || !HEX.test(backupSha)) return undefined;
    return { v: 1, active: true, wrote: o["wrote"], hadFile: true, backup, backupSha, at: o["at"] };
  }
  if (backup !== null || backupSha !== null) return undefined;
  return { v: 1, active: true, wrote: o["wrote"], hadFile: false, backup: null, backupSha: null, at: o["at"] };
}

export function saveConnectState(home: string, state: ConnectState): void {
  writeDoc(home, CONNECT_STATE_DOC, state);
}
