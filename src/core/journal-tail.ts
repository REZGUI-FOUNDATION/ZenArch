// The parsed lines of the newest day files, kept between reads (P6-163, audit 1.1). A busy day file is 30 MB; parsing it
// again for every report took half a second and most of a core while agents worked. Now a read parses only the bytes
// added since the last one. The kept copy is dropped and the file read again from the start when it was replaced
// (another file id), cut (smaller than what was read) or changed before the read point (its last read bytes differ).
// A torn last line is never kept: it is reported as torn now and read again next time, when it may be whole.
// Only the last MAX_FILES files read are kept (today and yesterday, about 40 MB of memory for a 30 MB day).
import { closeSync, openSync, readSync, statSync } from "node:fs";

/** One line that came out as a value, or the reason it did not. Line numbers start at 1. */
export interface Parsed<T> { found: { value: T; line: number }[]; bad: { line: number; reason: string }[] }

interface Kept<T> extends Parsed<T> { ino: number; offset: number; lines: number; edge: Buffer }

export const MAX_FILES = 2;
const EDGE = 64;
const NEWLINE = 0x0a;
const kept = new Map<string, Kept<unknown>>();

function readBytes(file: string, from: number, length: number): Buffer {
  const out = Buffer.alloc(length);
  if (length === 0) return out;
  const fd = openSync(file, "r");
  try {
    let got = 0;
    while (got < length) {
      const n = readSync(fd, out, got, length - got, from + got);
      if (n === 0) break;
      got += n;
    }
    return out.subarray(0, got);
  } finally {
    closeSync(fd);
  }
}

/** The lines of one JSONL file, parsed once each. `parse` gives a value or the reason a line is bad. The arrays are shared: do not change them. */
export function readLines<T>(file: string, parse: (text: string) => T | string): Parsed<T> & { torn?: number } {
  const stat = statSync(file, { throwIfNoEntry: false });
  if (stat === undefined) {
    kept.delete(file);
    return { found: [], bad: [] };
  }
  let entry = kept.get(file) as Kept<T> | undefined;
  const same = entry !== undefined && entry.ino === stat.ino && stat.size >= entry.offset
    && readBytes(file, entry.offset - entry.edge.length, entry.edge.length).equals(entry.edge);
  if (entry === undefined || !same) entry = { found: [], bad: [], ino: stat.ino, offset: 0, lines: 0, edge: Buffer.alloc(0) };
  const added = readBytes(file, entry.offset, stat.size - entry.offset);
  const end = added.lastIndexOf(NEWLINE) + 1; // 0 when no whole line was added
  if (end > 0) {
    // Cut at a newline byte, so a character of several bytes is never split.
    const text = added.toString("utf8", 0, end - 1);
    for (const line of text.split("\n")) {
      entry.lines += 1;
      const value = parse(line);
      if (typeof value === "string") entry.bad.push({ line: entry.lines, reason: value });
      else entry.found.push({ value, line: entry.lines });
    }
    entry.offset += end;
    entry.edge = Buffer.from(added.subarray(Math.max(0, end - EDGE), end));
  }
  kept.delete(file); // newest last, so the oldest goes first
  kept.set(file, entry as Kept<unknown>);
  while (kept.size > MAX_FILES) kept.delete(kept.keys().next().value as string);
  return end < added.length ? { found: entry.found, bad: entry.bad, torn: entry.lines + 1 } : { found: entry.found, bad: entry.bad };
}

/** Forget every kept file (tests). */
export function forgetKept(): void {
  kept.clear();
}
