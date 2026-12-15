// Resource locks (P3-005, P3-045): no two agent sessions edit one file at once. Zero dependencies, so the
// lock hook (P3-046) can run it as `node <file>`; the server reads the same files. One lock is one file,
// <home>/control/locks/<sha256 of the resolved path>.json, holding { path, holder, taken, until }.
// It is linked in from a complete temp file, and a link fails if the name exists, so two takers cannot both win. An expired or broken lock is taken
// over by renaming it away first: only one rename of the same file can succeed.
import { createHash, randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/** A lock lasts 10 minutes and each edit of its holder renews it. */
export const LEASE_MS = 10 * 60_000;
const MAX_HOLDER = 200;

/** The folder of the lock files. */
export function lockDir(home) {
  return path.join(home, "control", "locks");
}

/** The resolved path as locks compare it (case-insensitive on Windows). Pure. */
export function lockKey(filePath, platform = process.platform) {
  const full = path.resolve(filePath);
  return platform === "win32" ? full.toLowerCase() : full;
}

/** The lock file name of a path. Pure. */
export function lockName(filePath, platform = process.platform) {
  return `${createHash("sha256").update(lockKey(filePath, platform)).digest("hex")}.json`;
}

/** A lock from its file text, or undefined when it is not one. Pure. */
export function parseLock(text) {
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (v === null || typeof v !== "object") return undefined;
  const { path: p, holder, taken, until } = v;
  if (typeof p !== "string" || typeof holder !== "string" || typeof taken !== "string" || typeof until !== "string" || Number.isNaN(Date.parse(until))) return undefined;
  return { path: p, holder, taken, until };
}

/** What a holder may do with a lock at `now`: "free" (none), "mine", "expired" or "held". Pure. */
export function lockState(lock, holder, now) {
  if (lock === undefined) return "free";
  if (Date.parse(lock.until) <= now.getTime()) return "expired";
  return lock.holder === holder ? "mine" : "held";
}

// Windows refuses to open, rename or link a file another process is renaming or deleting at that moment
// (EPERM, EBUSY, EACCES). Those mean "someone else is busy with it": wait a little and look again.
const BUSY = new Set(["EPERM", "EBUSY", "EACCES"]);
const ATTEMPTS = 8;
const busy = (e) => Boolean(e && BUSY.has(e.code));
function pause(attempt) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2 + attempt * 3);
}

/** undefined when there is no lock file; { busy: true } when another process holds it right now. */
function readLockFile(file) {
  try {
    return { lock: parseLock(readFileSync(file, "utf8")) };
  } catch (e) {
    if (e && e.code === "ENOENT") return undefined;
    return busy(e) ? { busy: true, lock: undefined } : { lock: undefined };
  }
}

function lockText(filePath, holder, taken, now) {
  return `${JSON.stringify({ path: filePath, holder, taken, until: new Date(now.getTime() + LEASE_MS).toISOString() })}\n`;
}

/**
 * Take or renew the lock of a path for a holder (a session id).
 * Returns { ok: true, renewed, lock } or { ok: false, lock } with the other holder's lock.
 */
export function takeLock(home, filePath, holder, now = new Date()) {
  if (typeof holder !== "string" || holder === "" || holder.length > MAX_HOLDER) throw new Error("invalid holder");
  const dir = lockDir(home);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, lockName(filePath));
  const full = path.resolve(filePath);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt > 0) pause(attempt);
    // Write the whole lock to a temp file, then link it in: the link fails if a lock exists, and a reader
    // never sees a half-written lock.
    const tmp = `${file}.${randomUUID()}.tmp`;
    writeFileSync(tmp, lockText(full, holder, now.toISOString(), now), { mode: 0o600 });
    try {
      linkSync(tmp, file);
      return { ok: true, renewed: false, lock: parseLock(readFileSync(file, "utf8")) };
    } catch (e) {
      if (busy(e)) continue;
      if (!e || e.code !== "EEXIST") throw e;
    } finally {
      rmSync(tmp, { force: true });
    }
    const found = readLockFile(file);
    if (found === undefined || found.busy) continue; // released or being moved right now: try again
    const state = found.lock === undefined ? "expired" : lockState(found.lock, holder, now);
    if (state === "held") return { ok: false, lock: found.lock };
    if (state === "mine") {
      const tmp = `${file}.${randomUUID()}.tmp`;
      writeFileSync(tmp, lockText(full, holder, found.lock.taken, now), { mode: 0o600 });
      try {
        renameSync(tmp, file);
      } catch (e) {
        rmSync(tmp, { force: true });
        if (busy(e)) continue;
        throw e;
      }
      return { ok: true, renewed: true, lock: parseLock(readFileSync(file, "utf8")) };
    }
    // Expired or broken: whoever renames it away first takes it over; the others see it gone and retry.
    // Between our read and our rename, another taker may have replaced it with a fresh lock: if what we moved
    // is not expired, link it back (link fails if a newer lock is already there) and look again.
    const stale = `${file}.${randomUUID()}.stale`;
    try {
      renameSync(file, stale);
    } catch (e) {
      if (e && (e.code === "ENOENT" || busy(e))) continue;
      throw e;
    }
    const moved = readLockFile(stale);
    if (moved?.lock !== undefined && lockState(moved.lock, holder, now) !== "expired") {
      try {
        linkSync(stale, file);
      } catch (e) {
        if (!e || (e.code !== "EEXIST" && !busy(e))) throw e;
      }
    }
    rmSync(stale, { force: true });
  }
  const last = readLockFile(file);
  return { ok: false, lock: last?.lock };
}

/** Remove the lock of a path. With a holder, only that holder's lock; without, any (the human's release). */
export function releaseLock(home, filePath, holder) {
  const file = path.join(lockDir(home), lockName(filePath));
  const found = readLockFile(file);
  if (found === undefined) return false;
  if (holder !== undefined && found.lock?.holder !== holder) return false;
  rmSync(file, { force: true });
  return true;
}

/** The locks that are not expired at `now`, sorted by path. */
export function listLocks(home, now = new Date()) {
  let names;
  try {
    names = readdirSync(lockDir(home));
  } catch {
    return [];
  }
  const out = [];
  for (const n of names) {
    if (!/^[0-9a-f]{64}\.json$/.test(n)) continue;
    const found = readLockFile(path.join(lockDir(home), n));
    if (found?.lock !== undefined && Date.parse(found.lock.until) > now.getTime()) out.push(found.lock);
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
