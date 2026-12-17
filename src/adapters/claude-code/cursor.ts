// A byte cursor for reading a growing JSONL file, and a small store that remembers cursors.
// Claude Code writes session transcripts as JSONL files that only grow while a session runs:
// https://code.claude.com/docs/en/sessions (the entry format is internal and changes between versions,
// so this file only splits lines and never looks inside them).
// Old transcripts are deleted after cleanupPeriodDays: https://code.claude.com/docs/en/claude-directory
// readNew() returns only complete lines (ending in byte 0x0A). A torn last line is not consumed,
// so the next call reads it whole. Lines are split on bytes and decoded one by one, so a multi-byte
// UTF-8 character that crosses a chunk border is never broken.
// The store keeps cursors in <home>/adapters/claude-code/cursors.json (atomic write, owner-only).

import { closeSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { resolveInside } from "../../core/paths.ts";
import { replaceFile } from "../../sensors/replace-file.mjs";

const NEWLINE = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const DEFAULT_MAX_LINE_BYTES = 16 * 1024 * 1024;
const DEFAULT_CHUNK_BYTES = 1024 * 1024;

/** Bytes consumed so far, and the file size when it was last read. */
export interface Cursor {
  offset: number;
  size: number;
}

export interface ReadNewResult {
  /** Complete, non-empty lines. offset = start byte in the file; bytes = length without the "\n". */
  lines: { offset: number; bytes: number; text: string }[];
  cursor: Cursor;
  /** True when the file had shrunk below the old offset, so reading restarted at 0. */
  reset: boolean;
  /** Count of over-long lines that were skipped. */
  skipped: number;
}

export interface ReadNewOptions {
  maxLineBytes?: number;
  chunkBytes?: number;
}

/** Read the complete lines added to a file since the cursor. Never throws for a missing file. */
export function readNew(file: string, cursor: Cursor | undefined, options: ReadNewOptions = {}): ReadNewResult {
  const maxLine = Math.max(1, options.maxLineBytes ?? DEFAULT_MAX_LINE_BYTES);
  const chunkBytes = Math.max(1, options.chunkBytes ?? DEFAULT_CHUNK_BYTES);
  const before: Cursor = cursor ?? { offset: 0, size: 0 };
  const result: ReadNewResult = { lines: [], cursor: before, reset: false, skipped: 0 };
  let fd: number;
  try {
    fd = openSync(file, "r");
  } catch {
    return result;
  }
  try {
    const size = fstatSync(fd).size;
    let offset = before.offset;
    if (size < offset) {
      result.reset = true;
      offset = 0;
    }
    let pending: Buffer[] = []; // pieces of the line being built
    let pendingBytes = 0;
    let lineStart = offset; // start byte of the line being built
    let skipping = false; // inside an over-long line: drop bytes up to the next newline
    let pos = offset;
    const chunk = Buffer.allocUnsafe(chunkBytes);
    while (pos < size) {
      const n = readSync(fd, chunk, 0, Math.min(chunkBytes, size - pos), pos);
      if (n <= 0) break;
      let from = 0;
      while (from < n) {
        const nl = chunk.indexOf(NEWLINE, from);
        const end = nl === -1 || nl >= n ? n : nl;
        if (!skipping) {
          pending.push(Buffer.from(chunk.subarray(from, end)));
          pendingBytes += end - from;
          if (pendingBytes > maxLine) {
            skipping = true;
            pending = [];
            pendingBytes = 0;
          }
        }
        if (end === n) break; // no newline in the rest of this chunk
        const next = pos + end + 1; // first byte after the newline
        if (skipping) {
          result.skipped += 1;
          skipping = false;
        } else {
          pushLine(result, lineStart, pending, pendingBytes);
        }
        pending = [];
        pendingBytes = 0;
        lineStart = next;
        offset = next;
        from = end + 1;
      }
      pos += n;
    }
    result.cursor = { offset, size };
  } finally {
    closeSync(fd);
  }
  return result;
}

function pushLine(result: ReadNewResult, start: number, pieces: Buffer[], bytes: number): void {
  if (bytes === 0) return;
  let buf = pieces.length === 1 ? (pieces[0] as Buffer) : Buffer.concat(pieces, bytes);
  if (buf.length > 0 && buf[buf.length - 1] === CARRIAGE_RETURN) buf = buf.subarray(0, buf.length - 1);
  if (buf.length === 0) return;
  result.lines.push({ offset: start, bytes, text: buf.toString("utf8") });
}

const CursorSchema = z.object({ offset: z.number().int().min(0), size: z.number().int().min(0) });
const StoreSchema = z.object({
  v: z.literal(1),
  savedAt: z.number().int().min(0),
  cursors: z.record(z.string(), CursorSchema),
});

/** Remembers one cursor per file, in <home>/adapters/claude-code/cursors.json. */
export class CursorStore {
  readonly savedAt: number | undefined;
  readonly #home: string;
  readonly #cursors = new Map<string, Cursor>();

  constructor(home: string) {
    this.#home = home;
    let savedAt: number | undefined;
    try {
      const parsed = StoreSchema.safeParse(JSON.parse(readFileSync(resolveInside(home, STORE_PATH), "utf8")));
      if (parsed.success) {
        savedAt = parsed.data.savedAt;
        for (const [file, c] of Object.entries(parsed.data.cursors)) this.#cursors.set(file, c);
      }
    } catch {
      // silent: missing, unreadable or invalid: start empty
    }
    this.savedAt = savedAt;
  }

  get(file: string): Cursor | undefined {
    const c = this.#cursors.get(file);
    return c ? { ...c } : undefined;
  }

  /** Set in memory only; call save() to write. */
  set(file: string, cursor: Cursor): void {
    this.#cursors.set(file, { offset: cursor.offset, size: cursor.size });
  }

  delete(file: string): void {
    this.#cursors.delete(file);
  }

  files(): string[] {
    return [...this.#cursors.keys()];
  }

  /** Atomic write: <file>.<pid>.tmp then rename. */
  save(): void {
    const target = resolveInside(this.#home, STORE_PATH);
    mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    const body = JSON.stringify({ v: 1, savedAt: Date.now(), cursors: Object.fromEntries(this.#cursors) });
    const tmp = `${target}.${process.pid}.tmp`;
    writeFileSync(tmp, body, { mode: 0o600 });
    replaceFile(tmp, target);
  }
}

const STORE_PATH = "adapters/claude-code/cursors.json";
