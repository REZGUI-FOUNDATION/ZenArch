// File locks (P3-049): the locks that are not expired, grouped by the session that holds them, and the
// human's release through POST /api/locks/release (audited there). The server sends only the file's name
// and its folder's last name, never a full path.
import { readOffered } from "./offered.ts";

export interface LockRow { id: string; file: string; folder: string; holder: string; taken: string; until: string }

/** The locks the server sent, without the broken ones. Pure. */
export function parseLocks(v: unknown): LockRow[] {
  const list = typeof v === "object" && v !== null ? (v as Record<string, unknown>)["locks"] : undefined;
  if (!Array.isArray(list)) return [];
  return list.filter((l): l is LockRow => {
    if (typeof l !== "object" || l === null) return false;
    const o = l as Record<string, unknown>;
    return ["id", "file", "folder", "holder", "taken", "until"].every((k) => typeof o[k] === "string");
  });
}

/** The locks of each holder, holders and files in name order. Pure. */
export function byHolder(locks: readonly LockRow[]): [string, LockRow[]][] {
  const map = new Map<string, LockRow[]>();
  for (const l of locks) map.set(l.holder, [...(map.get(l.holder) ?? []), l]);
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([h, ls]) => [h, ls.sort((x, y) => x.file.localeCompare(y.file))]);
}

export async function fetchLocks(doFetch: typeof fetch = fetch): Promise<LockRow[] | undefined> {
  try {
    const res = await readOffered("/api/locks", doFetch);
    return res.ok ? parseLocks(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

export async function releaseLock(id: string, doFetch: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await doFetch("/api/locks/release", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    return res.ok;
  } catch {
    return false;
  }
}
