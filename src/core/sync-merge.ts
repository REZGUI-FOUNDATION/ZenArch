// Merge the append-only control logs of two devices (task P10-004, design docs/design/P10-001-sync.md). Pure:
// two record lists in, one list out; no file, clock or network access. A record's key is (origin, seq): the
// device that wrote it and its sequence number there. Merging keeps one copy per key, so the same pack applied
// twice changes nothing, and two devices that hold the same records give the same order. No record is ever
// changed or dropped: a second, different record under a key already held is kept out and counted.
import { parseRecord } from "./control.ts";
import type { ControlRecord } from "./control.ts";

/** A control record as sync sees it; records written before sync have no origin and belong to the device that holds them. */
export interface SyncRecord extends ControlRecord { origin?: string }
export interface MergeResult { records: SyncRecord[]; added: number; duplicates: number; conflicts: number; refused: number }

const ORIGIN = /^[a-f0-9]{16,64}$/;
const keyOf = (r: SyncRecord, local: string): string => `${r.origin ?? local}\u0000${r.seq}`;
const same = (a: SyncRecord, b: SyncRecord): boolean => JSON.stringify({ ...a, origin: undefined }) === JSON.stringify({ ...b, origin: undefined });

/** The merged order: by time, then origin, then sequence number. Pure and total, so every device sorts alike. */
export function compareRecords(a: SyncRecord, b: SyncRecord, local: string): number {
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
  const oa = a.origin ?? local;
  const ob = b.origin ?? local;
  if (oa !== ob) return oa < ob ? -1 : 1;
  return a.seq - b.seq;
}

/**
 * Merge `incoming` (records of other devices, each with its origin) into `local` (this device's log, whose
 * records without origin are this device's, `localOrigin`). A record that is not a valid control record, or has
 * no valid origin, is refused and counted. Pure.
 */
export function mergeLogs(local: readonly SyncRecord[], incoming: readonly unknown[], localOrigin: string): MergeResult {
  if (!ORIGIN.test(localOrigin)) throw new Error("the local origin is 16 to 64 lowercase hex characters");
  const byKey = new Map<string, SyncRecord>();
  for (const r of local) byKey.set(keyOf(r, localOrigin), r);
  let added = 0;
  let duplicates = 0;
  let conflicts = 0;
  let refused = 0;
  for (const raw of incoming) {
    const r = parseRecord(JSON.stringify(raw)) as SyncRecord | undefined;
    if (!r || typeof r.origin !== "string" || !ORIGIN.test(r.origin)) { refused++; continue; }
    const key = keyOf(r, localOrigin);
    const held = byKey.get(key);
    if (held === undefined) { byKey.set(key, r); added++; }
    else if (same(held, r)) duplicates++;
    else conflicts++;
  }
  const records = [...byKey.values()].sort((a, b) => compareRecords(a, b, localOrigin));
  return { records, added, duplicates, conflicts, refused };
}
