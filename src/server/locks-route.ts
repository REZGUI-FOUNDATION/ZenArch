// /api/locks (P3-005, P3-049): the file locks that are not expired, and the human's release. A lock is
// named by its file name in control/locks/ (the hash of its path), so the browser never sends a path; the
// list gives only the file's name and its folder's last name, as the situation report does. A release
// passes the shared write checks (http.ts and readJsonWrite) and is audited with the holder and the path.
import { AuditLog } from "../core/audit.ts";
import { listLocks, lockName, releaseLock } from "../sensors/locks.mjs";
import type { Lock } from "../sensors/locks.mjs";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const LOCK_PATHS = ["/api/locks", "/api/locks/release"] as const;

export interface LockView { id: string; file: string; folder: string; holder: string; taken: string; until: string }

/** What the browser may see of a lock. Pure. */
export function lockView(lock: Lock): LockView {
  const id = lockName(lock.path).replace(/\.json$/, "");
  const parts = lock.path.split(/[\\/]/).filter((x) => x !== "");
  return { id, file: parts.at(-1) ?? lock.path, folder: parts.at(-2) ?? "", holder: lock.holder, taken: lock.taken, until: lock.until };
}

export function locksRoute(home: string): Route {
  let audit: AuditLog | undefined;
  return async (req, res, url) => {
    const p = url.pathname;
    if (!(LOCK_PATHS as readonly string[]).includes(p)) return false;
    if (p === "/api/locks") {
      if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 405, { error: "GET only" });
      return reply(res, 200, { locks: listLocks(home).map(lockView) });
    }
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const id = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["id"] : undefined;
    if (typeof id !== "string" || !/^[0-9a-f]{64}$/.test(id)) return reply(res, 400, { error: "id is the id of a lock in the list" });
    const lock = listLocks(home).find((l) => lockView(l).id === id);
    if (lock === undefined) return reply(res, 404, { error: "no such lock: it was released or it ran out" });
    if (!releaseLock(home, lock.path)) return reply(res, 404, { error: "no such lock: it was released or it ran out" });
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action: "lock.release", target: lock.path, detail: { holder: lock.holder, by: "human" } });
    return reply(res, 200, { released: id });
  };
}
