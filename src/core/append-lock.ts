// One writer at a time for "read the tail, then append" across processes (P6-163, audit 2.3). The server, the
// guardian and short CLI commands all append to the same record logs and the same audit chain. Without a lock two
// of them can read the same last seq and both write the next one: the audit chain forks and a record log drops
// the later record. The lock is one file next to the log, created with the exclusive flag "wx": only one process
// can create it. It holds the owner's pid and a random token. A lock whose owner is no longer running, or that is
// older than LOCK_STALE_MS, is taken over; the holder always removes its own lock in `finally`.
// Waits block the process (the appends are synchronous), but a lock is held for about a millisecond.
import { randomUUID } from "node:crypto";
import { closeSync, fstatSync, openSync, readFileSync, rmSync, statSync, unlinkSync, writeSync } from "node:fs";

/** An append holds the lock for milliseconds; one this old was left by a process that hung or died. */
export const LOCK_STALE_MS = 10_000;
/** The longest wait for another writer before giving up. Longer than LOCK_STALE_MS, so a left lock is cleared first. */
export const LOCK_WAIT_MS = 15_000;
// Windows answers these for a moment while another process creates or deletes the same file.
const TRANSIENT = new Set(["EPERM", "EACCES", "EBUSY"]);
const cell = new Int32Array(new SharedArrayBuffer(4));
/** Locks this process holds now: a nested append to the same log goes straight through. */
const held = new Set<string>();

export class LockBusy extends Error {
  override name = "LockBusy";
  constructor(file: string) {
    super(`another ZenArch process kept ${file} locked for ${LOCK_WAIT_MS / 1000} s; nothing was written`);
  }
}

const code = (e: unknown): string | undefined => (e as NodeJS.ErrnoException | undefined)?.code;

function sleep(ms: number): void {
  Atomics.wait(cell, 0, 0, ms);
}

/** True when a process with this pid runs on this computer (EPERM: it runs as another user). */
export function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return code(e) === "EPERM";
  }
}

function readLock(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    if (code(e) === "ENOENT" || TRANSIENT.has(code(e) ?? "")) return undefined; // gone, or being removed now
    throw e;
  }
}

/** The owner pid in a lock's text, or undefined while it is still being written. Pure. */
export function lockOwner(text: string): number | undefined {
  const pid = Number(text.split(" ")[0]);
  return Number.isInteger(pid) && pid > 0 ? pid : undefined;
}

/** Remove a lock that was left behind. It is read again just before, so a fresh lock is never removed for an old one. */
function clearIfStale(file: string, now: number): void {
  const text = readLock(file);
  if (text === undefined) return;
  let age: number;
  try {
    age = now - statSync(file).mtimeMs;
  } catch {
    // silent: the lock was released between the read and the stat; the next try creates it
    return;
  }
  const owner = lockOwner(text);
  const left = age > LOCK_STALE_MS || (owner !== undefined && owner !== process.pid && !pidAlive(owner));
  if (!left || readLock(file) !== text) return;
  try {
    rmSync(file, { force: true });
  } catch (e) {
    if (!TRANSIENT.has(code(e) ?? "")) throw e;
  }
}

/** The file id of the new lock, or undefined when another process holds it. */
function tryCreate(file: string, text: string): bigint | undefined {
  let fd: number;
  try {
    fd = openSync(file, "wx", 0o600);
  } catch (e) {
    if (code(e) === "EEXIST" || TRANSIENT.has(code(e) ?? "")) return undefined;
    throw e;
  }
  try {
    writeSync(fd, text);
    return fstatSync(fd, { bigint: true }).ino;
  } finally {
    closeSync(fd);
  }
}

/** Remove our lock. After a takeover the file there is another one (another id): it is left alone. */
function release(file: string, ino: bigint): void {
  const end = Date.now() + 1000;
  for (;;) {
    try {
      // The id, not the text: reading the file costs milliseconds on Windows (the virus scanner looks at it).
      if (statSync(file, { bigint: true }).ino === ino) unlinkSync(file);
      return;
    } catch (e) {
      if (code(e) === "ENOENT") return;
      if (!TRANSIENT.has(code(e) ?? "") || Date.now() >= end) throw e;
      sleep(2);
    }
  }
}

/**
 * Run `fn` while this process alone holds `lockFile` (its folder must exist). Throws LockBusy after LOCK_WAIT_MS.
 * `waitMs` is for tests.
 */
export function withAppendLock<T>(lockFile: string, fn: () => T, waitMs: number = LOCK_WAIT_MS): T {
  if (held.has(lockFile)) return fn();
  const text = `${process.pid} ${randomUUID()}`;
  const deadline = Date.now() + waitMs;
  let ino: bigint | undefined;
  for (let delay = 1; (ino = tryCreate(lockFile, text)) === undefined; delay = Math.min(delay * 2, 16)) {
    clearIfStale(lockFile, Date.now());
    if (Date.now() >= deadline) throw new LockBusy(lockFile);
    sleep(delay + Math.floor(Math.random() * delay)); // jitter, so two waiters do not keep meeting
  }
  held.add(lockFile);
  try {
    return fn();
  } finally {
    held.delete(lockFile);
    release(lockFile, ino);
  }
}
