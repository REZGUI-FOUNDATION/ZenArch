// The journal: the raw, append-only event log, one JSON line per event.
// Files are <home>/events/YYYY-MM-DD.jsonl; the day is the UTC day of the record's timestamp.
// Append writes one whole line in one write call, after a newline if a crash left a torn last line. The reader never throws on bad data:
// a torn last line (a crash in the middle of a write) and broken lines are skipped and reported.
// Every path goes through resolveInside(); folders are owner-only (0o700), files too (0o600).
// The SQLite index is built from these files later; the files stay the source of truth.

import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { appendLine } from "../sensors/append-line.mjs";
import { resolveInside } from "./paths.ts";

const TYPE_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** One line of the journal. */
export interface JournalRecord {
  v: 1;
  id: string;
  ts: string;
  type: string;
  source?: string;
  data: unknown;
}

/** A line that could not be used, with where it was and why. Line numbers start at 1. */
export interface BadLine {
  day: string;
  line: number;
  reason: string;
}

/** A record with the file it came from. */
export interface LocatedRecord {
  record: JournalRecord;
  day: string;
  line: number;
}

export interface ReadResult {
  records: JournalRecord[];
  bad: BadLine[];
}

const RecordSchema = z
  .object({
    v: z.literal(1),
    id: z.string().min(1),
    ts: z.iso.datetime(),
    type: z.string().regex(TYPE_PATTERN),
    source: z.string().optional(),
    data: z.unknown(),
  })
  .refine((r) => "data" in r, { message: "missing data" });

/** The UTC day (YYYY-MM-DD) of a date. */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Read one JSONL file as lines: the complete lines, plus whether the last one was torn. */
export function splitLines(text: string): { lines: string[]; torn: boolean } {
  if (text === "") return { lines: [], torn: false };
  const lines = text.split("\n");
  const last = lines.pop() ?? "";
  if (last === "") return { lines, torn: false };
  return { lines: [...lines, last], torn: true };
}

export class Journal {
  readonly #home: string;

  constructor(home: string) {
    this.#home = home;
  }

  /** Add one record at the end of the day file for `options.at` (default: now, UTC day). */
  append(type: string, data: unknown, options: { source?: string; at?: Date } = {}): JournalRecord {
    if (!TYPE_PATTERN.test(type)) {
      throw new Error(`journal type must look like "area.action", got "${type}"`);
    }
    if (JSON.stringify(data) === undefined) {
      throw new Error("journal data must be JSON-serialisable (undefined, functions and symbols are not)");
    }
    const at = options.at ?? new Date();
    const record: JournalRecord = { v: 1, id: randomUUID(), ts: at.toISOString(), type, data };
    if (options.source !== undefined) record.source = options.source;
    const line = `${JSON.stringify(record)}\n`;
    const dir = resolveInside(this.#home, "events");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    appendLine(resolveInside(this.#home, `events/${utcDay(at)}.jsonl`), line);
    return record;
  }

  /** The days that have a file, oldest first. Other names in the folder are ignored. */
  days(): string[] {
    const dir = resolveInside(this.#home, "events");
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .map((name) => DAY_FILE.exec(name)?.[1])
      .filter((day): day is string => day !== undefined)
      .sort();
  }

  /** Read one day (YYYY-MM-DD). A missing file is an empty result. */
  read(day: string): ReadResult {
    const { found, bad } = this.#scanDay(day);
    return { records: found.map((f) => f.record), bad };
  }

  /** Read every day in order. */
  readAll(): ReadResult {
    const { found, bad } = this.scan();
    return { records: found.map((f) => f.record), bad };
  }

  /** Like readAll(), but every record carries its day and line number (used to build the index). */
  scan(): { found: LocatedRecord[]; bad: BadLine[] } {
    const all: { found: LocatedRecord[]; bad: BadLine[] } = { found: [], bad: [] };
    for (const day of this.days()) {
      const one = this.#scanDay(day);
      all.found.push(...one.found);
      all.bad.push(...one.bad);
    }
    return all;
  }

  #scanDay(day: string): { found: LocatedRecord[]; bad: BadLine[] } {
    if (!DAY_PATTERN.test(day)) throw new Error(`day must look like YYYY-MM-DD, got "${day}"`);
    const file = resolveInside(this.#home, `events/${day}.jsonl`);
    const result: { found: LocatedRecord[]; bad: BadLine[] } = { found: [], bad: [] };
    if (!existsSync(file)) return result;
    const { lines, torn } = splitLines(readFileSync(file, "utf8"));
    lines.forEach((text, index) => {
      const line = index + 1;
      if (torn && index === lines.length - 1) {
        result.bad.push({ day, line, reason: "torn last line" });
        return;
      }
      const record = parseRecord(text);
      if (typeof record === "string") result.bad.push({ day, line, reason: record });
      else result.found.push({ record, day, line });
    });
    return result;
  }
}

// A record, or the reason the line is not one.
function parseRecord(text: string): JournalRecord | string {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return "not valid JSON";
  }
  const parsed = RecordSchema.safeParse(json);
  if (!parsed.success) return `invalid record: ${parsed.error.issues[0]?.message ?? "unknown"}`;
  return parsed.data as JournalRecord;
}
