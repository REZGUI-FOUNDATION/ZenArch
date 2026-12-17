// Resource locks (P3-005, P3-045): no two agent sessions edit one file at once. Zero dependencies, so the
// lock hook (P3-046) can run it as `node <file>`; the server reads the same files. One lock is one file,
// <home>/control/locks/<sha256 of the resolved path>.json, holding { path, holder, taken, until }.
// A free lock is linked in from a complete temp file; the link fails if the name exists, so two takers cannot
// both win. A lock that exists is renewed, taken over or removed only behind an exclusive guard file
// (<name>.json.guard): the lock is read again under the guard and replaced in one rename, so the name is never
// empty in between and nobody can link a second lock.
import { createHash, randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

/** A lock lasts 10 minutes and each edit of its holder renews it. */
export const LEASE_MS = 10 * 60_000;
const MAX_HOLDER = 200;
/** How long one call may wait for another process. Waits block the process, so this stays under the hook's 1 s limit. */
const WAIT_MS = 500;
/** A guard is held for a few milliseconds; one this old was left by a process that died. */
const GUARD_STALE_MS = 10_000;
// Windows answers these for a moment while another process has the file open or is deleting it.
const TRANSIENT = new Set(["EPERM", "EACCES", "EBUSY"]);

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
    // silent: a lock file that is not JSON is no lock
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

function pause() {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
}

/** Run a file operation, again while Windows says the file is busy, until the deadline. */
function retry(deadline, op) {
  for (;;) {
    try {
      return op();
    } catch (e) {
      if (!TRANSIENT.has(e?.code) || Date.now() >= deadline) throw e;
      pause();
    }
  }
}

/** undefined when there is no lock file; { lock: undefined } when its text is not a lock. */
function readLockFile(file, deadline = 0) {
  try {
    return { lock: parseLock(retry(deadline, () => readFileSync(file, "utf8"))) };
  } catch (e) {
    if (e?.code === "ENOENT") return undefined;
    throw e; // an unreadable lock is not a broken one: never take it over
  }
}

/** Run `fn` as the only process that changes this lock. Returns undefined when the guard stays taken. */
function withGuard(file, deadline, fn) {
  const guard = `${file}.guard`;
  for (;;) {
    try {
      writeFileSync(guard, "", { flag: "wx", mode: 0o600 });
      break;
    } catch (e) {
      if (e?.code !== "EEXIST" && !TRANSIENT.has(e?.code)) throw e;
    }
    try {
      if (Date.now() - statSync(guard).mtimeMs > GUARD_STALE_MS) rmSync(guard, { force: true });
    } catch {
      // silent: released in the meantime
    }
    if (Date.now() >= deadline) return undefined;
    pause();
  }
  try {
    return fn();
  } finally {
    retry(deadline, () => rmSync(guard, { force: true }));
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
  const deadline = Date.now() + WAIT_MS;
  // Write the whole lock to a temp file, then link or rename it in: a reader never sees a half-written lock.
  const put = (taken, place) => {
    const tmp = `${file}.${randomUUID()}.tmp`;
    const text = lockText(full, holder, taken, now);
    writeFileSync(tmp, text, { mode: 0o600 });
    try {
      retry(deadline, () => place(tmp));
      return parseLock(text);
    } finally {
      rmSync(tmp, { force: true });
    }
  };
  do {
    let found = readLockFile(file, deadline);
    if (found === undefined) {
      try {
        return { ok: true, renewed: false, lock: put(now.toISOString(), (tmp) => linkSync(tmp, file)) };
      } catch (e) {
        if (e?.code !== "EEXIST") throw e;
        continue; // another taker was first: look again
      }
    }
    if (lockState(found.lock, holder, now) === "held") return { ok: false, lock: found.lock };
    const done = withGuard(file, deadline, () => {
      found = readLockFile(file, deadline);
      if (found === undefined) return undefined; // released before we had the guard
      const state = found.lock === undefined ? "expired" : lockState(found.lock, holder, now);
      if (state === "held") return { ok: false, lock: found.lock };
      const renewed = state === "mine";
      return { ok: true, renewed, lock: put(renewed ? found.lock.taken : now.toISOString(), (tmp) => renameSync(tmp, file)) };
    });
    if (done !== undefined) return done;
  } while (Date.now() < deadline);
  throw new Error("the lock is busy"); // the hook fails open
}

/** Remove the lock of a path. With a holder, only that holder's lock; without, any (the human's release). */
export function releaseLock(home, filePath, holder) {
  const file = path.join(lockDir(home), lockName(filePath));
  const deadline = Date.now() + WAIT_MS;
  if (readLockFile(file, deadline) === undefined) return false;
  return withGuard(file, deadline, () => {
    const found = readLockFile(file, deadline);
    if (found === undefined || (holder !== undefined && found.lock?.holder !== holder)) return false;
    retry(deadline, () => rmSync(file, { force: true }));
    return true;
  }) ?? false;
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
    let found;
    try {
      found = readLockFile(path.join(lockDir(home), n), Date.now() + 50);
    } catch {
      // silent: a lock file that cannot be read now is skipped; the next listing shows it
      continue; // unreadable now: the next listing shows it
    }
    if (found?.lock !== undefined && Date.parse(found.lock.until) > now.getTime()) out.push(found.lock);
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
