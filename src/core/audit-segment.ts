// A new segment of the audit log (P6-097, design docs/design/P6-090-self-repair.md). When the last line is damaged,
// or the clock went back, the log refuses every entry, and ZenArch with it. The repair deletes and rewrites nothing:
// the old file stays byte for byte, and a new file starts with one entry that says why, holds the SHA-256 of the
// whole old file, and continues the chain from the last good entry.
//
// A repair must never hide tampering, so `explains` accepts very little. A crash in the middle of a write can leave
// one last line that is not JSON, and nothing else. Everything else stays an error for `audit verify`, with or
// without a new segment: a changed entry, a second damaged line, a damaged line before the last, entries that were
// seen and are gone, and an old file that changed after the segment was started.
import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, fsyncSync, linkSync, openSync, readFileSync, renameSync, rmSync, statSync, writeSync } from "node:fs";

import { GENESIS, hashOf, parseEntry } from "./audit.ts";
import type { AuditEntry, AuditProblem } from "./audit.ts";
import { auditFiles } from "./audit-files.ts";
import { splitLines, utcDay } from "./journal.ts";
import { resolveInside } from "./paths.ts";

export const SEGMENT_ACTION = "audit.segment";

/** The detail of the first entry of a segment. */
export interface SegmentDetail {
  kind: "tail" | "clock";
  reason: string;
  /** The file before, its SHA-256 and size at the moment of the repair. */
  file: string;
  sha256: string;
  size: number;
  /** The last good entry, which the chain continues from; seq 0 when there was none. */
  last: { seq: number; ts: string | null };
  /** Lines after the last good entry that cannot be used. */
  unusable: number;
  /** Entries ZenArch had seen before and that are gone now. */
  lost: number;
}

/** A break that a segment explains, as `audit verify` shows it. */
export interface AuditBreak { kind: "tail" | "clock"; reason: string; file: string; line: number; sha256: string; segment: string; entry: string; at: string; last: string | null }

const sha256 = (data: Buffer): string => createHash("sha256").update(data).digest("hex");
const read = (home: string, name: string): Buffer => readFileSync(resolveInside(home, `audit/${name}`));

/** Start a segment. `problem` comes from `AuditLog.problem()` a moment ago; `seen` is the newest head ZenArch saw. */
export function startSegment(home: string, problem: AuditProblem, now: Date, seen?: { seq: number }): AuditEntry {
  const files = auditFiles(home);
  const oldAt = files.findIndex((f) => f.name === problem.file);
  const old = files[oldAt];
  if (old === undefined) throw new Error("the damaged audit file is not there");
  // Another process repaired it since `problem` was read: a second segment for one file would break the chain.
  if (files.slice(oldAt + 1).some((f) => statSync(resolveInside(home, `audit/${f.name}`)).size > 0)) throw new Error("another segment was started at this moment");
  const data = read(home, old.name);
  // The last entry that is whole and unchanged, in this file or an earlier one.
  let last: AuditEntry | undefined;
  let unusable = 0;
  for (let i = oldAt; i >= 0 && last === undefined; i--) {
    const { lines } = splitLines((i === oldAt ? data : read(home, files[i]!.name)).toString("utf8"));
    for (const text of lines.reverse()) {
      const entry = parseEntry(text);
      if (typeof entry !== "string") {
        last = entry;
        break;
      }
      unusable += 1;
    }
  }
  const detail: SegmentDetail = {
    kind: problem.kind,
    reason: problem.kind === "clock" ? "the clock went back" : problem.reason.replace(/^[\d.-]+: /, ""),
    file: old.name,
    sha256: sha256(data),
    size: data.length,
    last: { seq: last?.seq ?? 0, ts: last?.ts ?? null },
    unusable,
    lost: Math.max(0, (seen?.seq ?? 0) - (last?.seq ?? 0)),
  };
  const body: Omit<AuditEntry, "hash"> = { v: 1, seq: (last?.seq ?? 0) + 1, ts: now.toISOString(), actor: "automation:repair", action: SEGMENT_ACTION, prev: last?.hash ?? GENESIS, target: old.name, detail };
  const entry: AuditEntry = { ...body, hash: hashOf(body) };
  // The name sorts after every file there is, also when the clock went back by days.
  const day = utcDay(now) > old.day ? utcDay(now) : old.day;
  const segment = Math.max(0, ...files.filter((f) => f.day === day).map((f) => f.segment)) + 1;
  writeOnce(home, `audit/${day}.${segment}.jsonl`, `${JSON.stringify(entry)}\n`);
  return entry;
}

/** Create a file whole or not at all, and never over another one: two processes may repair at the same moment. */
function writeOnce(home: string, sub: string, text: string): void {
  const to = resolveInside(home, sub);
  const tmp = resolveInside(home, `audit/.segment-${process.pid}-${randomBytes(4).toString("hex")}.tmp`);
  const fd = openSync(tmp, "wx", 0o600);
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  try {
    linkSync(tmp, to);
  } catch (e) {
    // A disk without hard links: a rename, after looking. An existing file always wins.
    if ((e as NodeJS.ErrnoException).code === "EEXIST" || existsSync(to)) throw new Error("another segment was started at this moment");
    renameSync(tmp, to);
  } finally {
    rmSync(tmp, { force: true });
  }
}

const isDetail = (v: unknown): v is SegmentDetail => {
  const d = v as Partial<SegmentDetail> | undefined;
  return typeof d === "object" && d !== null && (d.kind === "tail" || d.kind === "clock") && typeof d.reason === "string" && typeof d.file === "string" && typeof d.sha256 === "string" && typeof d.lost === "number" && typeof d.last === "object";
};

/** What `verify` found at the end of one file: nothing, or its first failure. */
export interface FileEnd { name: string; data: Buffer; lines: number; failure?: { line: number; reason: string; notJson: boolean } }

/**
 * Does the first line of the next file explain how this file ended? The break, or the reason why not. A reason is
 * always an error: it names what is wrong in plain words. Pure.
 */
export function explains(old: FileEnd, next: { name: string; first: AuditEntry | string }): AuditBreak | string {
  const fail = old.failure;
  const e = next.first;
  if (typeof e === "string" || e.action !== SEGMENT_ACTION || !isDetail(e.detail)) return fail?.reason ?? "the segment does not start with its reason";
  const d = e.detail;
  if (d.file !== old.name) return `the segment ${next.name} names another file`;
  const found = sha256(old.data);
  if (found !== d.sha256) return `the file changed after ZenArch started ${next.name} (sha256 recorded ${d.sha256.slice(0, 12)}, found ${found.slice(0, 12)})`;
  if (d.lost > 0) return `${d.lost} ${d.lost === 1 ? "entry" : "entries"} that ZenArch had seen ${d.lost === 1 ? "is" : "are"} gone before ${next.name}`;
  if (d.kind === "tail") {
    if (fail === undefined) return `the segment ${next.name} explains a break that is not there`;
    if (fail.line !== old.lines) return `${fail.reason}; a crash damages only the last line`;
    if (!fail.notJson) return `${fail.reason}; a crash does not change an entry`;
  } else if (fail !== undefined) return fail.reason;
  return { kind: d.kind, reason: d.reason, file: old.name, line: fail?.line ?? old.lines, sha256: found, segment: next.name, entry: e.hash, at: e.ts, last: d.last.ts };
}
