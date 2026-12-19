// The audit log: an append-only record of who did what, chained with sha256 so that any edit,
// deletion or reordering is detectable. Files are <home>/audit/YYYY-MM-DD.jsonl (UTC day).
// Each entry holds seq (1, 2, 3...), prev (the hash of the entry before; 64 zeros for the first)
// and hash = sha256(canonicalJson(entry without hash)). The chain runs across day files.
// After a break the chain goes on in a segment file, YYYY-MM-DD.<n>.jsonl (audit-segment.ts).
// append() reads the tail again first, so several AuditLog objects (the server's routes) and short-lived
// writers in other processes (`zenarch run`, the guardian) extend one chain. The read of the tail and the append
// run under one lock across processes (audit/append.lock, append-lock.ts), so two appends never fork the chain.
// If the tail of the log is broken, append() refuses rather than fork it.

import { createHash } from "node:crypto";
import { appendFileSync, closeSync, fstatSync, mkdirSync, openSync, readFileSync, readSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { withAppendLock } from "./append-lock.ts";

/** How far behind the last entry a new one may be and still count as the same moment (clocks of two processes). */
export const CLOCK_SKEW_MS = 2000;
import { auditFiles } from "./audit-files.ts";
import { explains, SEGMENT_ACTION } from "./audit-segment.ts";
import type { AuditBreak, FileEnd } from "./audit-segment.ts";
import { splitLines, utcDay } from "./journal.ts";
import { resolveInside } from "./paths.ts";

export const GENESIS = "0".repeat(64);

/** One line of the audit log. */
export interface AuditEntry {
  v: 1;
  seq: number;
  ts: string;
  actor: string;
  action: string;
  target?: string;
  detail?: unknown;
  prev: string;
  hash: string;
}

export type VerifyResult =
  /** `breaks`: the chain holds across them, each explained by the first entry of a new segment (P6-097). */
  | { ok: true; count: number; breaks?: AuditBreak[] }
  | { ok: false; count: number; day: string; line: number; reason: string };

const HexHash = z.string().regex(/^[0-9a-f]{64}$/);
const EntrySchema = z.object({
  v: z.literal(1),
  seq: z.number().int().min(1),
  ts: z.iso.datetime(),
  actor: z.string().min(1),
  action: z.string().min(1),
  target: z.string().optional(),
  detail: z.unknown().optional(),
  prev: HexHash,
  hash: HexHash,
});

/** JSON with object keys sorted at every level, no whitespace. Throws on values JSON cannot hold. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("canonicalJson: number is not finite");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    const parts = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
    return `{${parts.join(",")}}`;
  }
  throw new Error(`canonicalJson: ${typeof value} is not a JSON value`);
}

export function hashOf(entry: Omit<AuditEntry, "hash">): string {
  return createHash("sha256").update(canonicalJson(entry)).digest("hex");
}

// An entry that parses and whose hash matches its content, or the reason it is not one.
export function parseEntry(text: string): AuditEntry | string {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return "not valid JSON";
  }
  const parsed = EntrySchema.safeParse(json);
  if (!parsed.success) return `invalid entry: ${parsed.error.issues[0]?.message ?? "unknown"}`;
  const { hash, ...rest } = json as AuditEntry;
  if (hashOf(rest) !== hash) return "hash does not match the content";
  return json as AuditEntry;
}

/** A clock this far behind the last entry went back; less than this passes by itself in a moment. */
export const CLOCK_SLACK_MS = 5000;

/** Why the log cannot take an entry now: its last line is damaged, or the clock is behind its last entry. */
export type AuditProblem = { kind: "tail"; file: string; reason: string } | { kind: "clock"; file: string; last: string; aheadMs: number };

/** The last line of a file, read from its end in growing pieces, so a long day costs the same as a short one. */
function lastLine(file: string): { text: string; torn: boolean } | undefined {
  const fd = openSync(file, "r");
  try {
    const { size } = fstatSync(fd);
    if (size === 0) return undefined;
    for (let want = 64 * 1024; ; want *= 4) {
      const buf = Buffer.alloc(Math.min(want, size));
      const got = buf.subarray(0, readSync(fd, buf, 0, buf.length, size - buf.length));
      const torn = got.at(-1) !== 0x0a;
      const body = torn ? got : got.subarray(0, -1);
      const cut = body.lastIndexOf(0x0a);
      if (cut >= 0 || buf.length === size) return { text: body.subarray(cut + 1).toString("utf8"), torn };
    }
  } finally {
    closeSync(fd);
  }
}

export class AuditLog {
  readonly #home: string;
  #tail: { seq: number; hash: string; ts: string } | undefined;
  #broken: string | undefined;
  /** The newest file with an entry, and its day. */
  #file: { name: string; day: string } | undefined;

  constructor(home: string) {
    this.#home = home;
    this.#loadTail();
  }

  /** Add one entry to the chain. Throws when the tail of the log is broken or `at` is before the last entry. */
  append(
    input: { actor: string; action: string; target?: string; detail?: unknown },
    options: { at?: Date } = {},
  ): AuditEntry {
    const dir = resolveInside(this.#home, "audit");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    // Joined, not resolved: the lock file comes and goes, and the folder was checked just now.
    return withAppendLock(path.join(dir, "append.lock"), () => this.#appendLocked(input, options.at ?? new Date()));
  }

  #appendLocked(input: { actor: string; action: string; target?: string; detail?: unknown }, at: Date): AuditEntry {
    this.#loadTail();
    if (this.#broken !== undefined) throw new Error(`audit log tail is broken, refusing to append: ${this.#broken}`);
    // Two processes on one PC can read clocks a millisecond or two apart (each Node process calibrates its own clock on
    // Windows). Inside the lock, an entry a little behind the last one takes the last one's time, so the chain keeps its
    // order; a clock that really went back (more than CLOCK_SKEW_MS) is still refused.
    if (this.#tail !== undefined && at.toISOString() < this.#tail.ts && Date.parse(this.#tail.ts) - at.getTime() <= CLOCK_SKEW_MS) at = new Date(this.#tail.ts);
    const ts = at.toISOString();
    if (this.#tail && ts < this.#tail.ts) throw new Error("audit entries must not go back in time");
    const body: Omit<AuditEntry, "hash"> = {
      v: 1,
      seq: (this.#tail?.seq ?? 0) + 1,
      ts,
      actor: input.actor,
      action: input.action,
      prev: this.#tail?.hash ?? GENESIS,
    };
    if (input.target !== undefined) body.target = input.target;
    if (input.detail !== undefined) body.detail = input.detail;
    const entry: AuditEntry = { ...body, hash: hashOf(body) };
    // After a clock that went back, the newest file may carry a later day: the chain goes on in it until then.
    const day = utcDay(at);
    const name = this.#file !== undefined && day <= this.#file.day ? this.#file.name : `${day}.jsonl`;
    appendFileSync(resolveInside(this.#home, `audit/${name}`), `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    this.#tail = { seq: entry.seq, hash: entry.hash, ts };
    return entry;
  }

  /** The last entry's seq and hash, or undefined for an empty log or a broken tail. */
  head(): { seq: number; hash: string } | undefined {
    this.#loadTail();
    return this.#tail && { seq: this.#tail.seq, hash: this.#tail.hash };
  }

  /** What stops append() now, or undefined. Read only; used by the health check (P6-095). */
  problem(now: Date = new Date()): AuditProblem | undefined {
    this.#loadTail();
    const file = this.#file?.name ?? "";
    if (this.#broken !== undefined) return { kind: "tail", file, reason: this.#broken };
    const aheadMs = this.#tail === undefined ? 0 : Date.parse(this.#tail.ts) - now.getTime();
    return aheadMs > CLOCK_SLACK_MS ? { kind: "clock", file, last: this.#tail!.ts, aheadMs } : undefined;
  }

  /** The hash of the entry with this seq, or undefined when no valid line has it. Read only. */
  hashAt(seq: number): string | undefined {
    for (const { name } of auditFiles(this.#home)) {
      const { lines } = splitLines(readFileSync(resolveInside(this.#home, `audit/${name}`), "utf8"));
      for (const text of lines) {
        const entry = parseEntry(text);
        if (typeof entry !== "string" && entry.seq === seq) return entry.hash;
      }
    }
    return undefined;
  }

  /**
   * Walk every file in order and return the first failure, or the number of entries checked. A segment
   * (audit-segment.ts) must explain how the file before it ended; a break it cannot explain is a failure.
   */
  verify(): VerifyResult {
    let count = 0;
    let prev = GENESIS;
    let old: FileEnd | undefined;
    const breaks: AuditBreak[] = [];
    const bad = (f: { name: string }, line: number, reason: string): VerifyResult => ({ ok: false, count, day: f.name.replace(/\.jsonl$/, ""), line, reason });
    for (const { name, segment } of auditFiles(this.#home)) {
      const data = readFileSync(resolveInside(this.#home, `audit/${name}`));
      const { lines, torn } = splitLines(data.toString("utf8"));
      if (lines.length === 0) continue;
      const first = parseEntry(lines[0]!);
      if (segment > 0 || old?.failure !== undefined || (typeof first !== "string" && first.action === SEGMENT_ACTION)) {
        if (old === undefined) return bad({ name }, 1, "a segment with no file before it");
        const why = explains(old, { name, first });
        if (typeof why === "string") return bad(old, old.failure?.line ?? old.lines, why);
        breaks.push(why);
      }
      old = { name, data, lines: lines.length };
      for (const [index, text] of lines.entries()) {
        const entry = parseEntry(text);
        const last = torn && index === lines.length - 1;
        const reason = typeof entry === "string" ? (last ? "torn last line" : entry)
          : entry.seq !== count + 1 ? `seq is ${entry.seq}, expected ${count + 1}`
          : entry.prev !== prev ? "prev does not match the previous hash"
          : last ? "torn last line" : undefined;
        if (typeof entry !== "string" && (reason === undefined || (last && reason === "torn last line"))) {
          prev = entry.hash; // also a whole entry that only lost its newline
          count += 1;
        }
        if (reason === undefined) continue;
        old.failure = { line: index + 1, reason, notJson: typeof entry !== "string" ? reason === "torn last line" : entry === "not valid JSON" };
        break;
      }
    }
    if (old?.failure !== undefined) return bad(old, old.failure.line, old.failure.reason);
    return breaks.length === 0 ? { ok: true, count } : { ok: true, count, breaks };
  }

  // Find the last entry: the last line of the newest day file that has any content.
  #loadTail(): void {
    this.#tail = undefined;
    this.#broken = undefined;
    this.#file = undefined;
    for (const { name, day } of auditFiles(this.#home).reverse()) {
      const last = lastLine(resolveInside(this.#home, `audit/${name}`));
      if (last === undefined) continue;
      this.#file = { name, day };
      if (last.torn) {
        this.#broken = `${day}: torn last line`;
        return;
      }
      const entry = parseEntry(last.text);
      if (typeof entry === "string") this.#broken = `${day}: ${entry}`;
      else this.#tail = { seq: entry.seq, hash: entry.hash, ts: entry.ts };
      return;
    }
  }
}
