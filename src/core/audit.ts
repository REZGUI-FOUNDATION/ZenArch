// The audit log: an append-only record of who did what, chained with sha256 so that any edit,
// deletion or reordering is detectable. Files are <home>/audit/YYYY-MM-DD.jsonl (UTC day).
// Each entry holds seq (1, 2, 3...), prev (the hash of the entry before; 64 zeros for the first)
// and hash = sha256(canonicalJson(entry without hash)). The chain runs across day files.
// append() reads the tail again first, so several AuditLog objects (the server's routes) and short-lived
// writers in other processes (`zenarch run`) extend one chain. Two appends at the very same moment could
// still fork it; verify() finds that. If the tail of the log is broken, append() refuses rather than fork it.

import { createHash } from "node:crypto";
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync } from "node:fs";
import { z } from "zod";

import { splitLines, utcDay } from "./journal.ts";
import { resolveInside } from "./paths.ts";

const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
const GENESIS = "0".repeat(64);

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
  | { ok: true; count: number }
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

function hashOf(entry: Omit<AuditEntry, "hash">): string {
  return createHash("sha256").update(canonicalJson(entry)).digest("hex");
}

// An entry that parses and whose hash matches its content, or the reason it is not one.
function parseEntry(text: string): AuditEntry | string {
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
  #day = "";

  constructor(home: string) {
    this.#home = home;
    this.#loadTail();
  }

  /** Add one entry to the chain. Throws when the tail of the log is broken or `at` is before the last entry. */
  append(
    input: { actor: string; action: string; target?: string; detail?: unknown },
    options: { at?: Date } = {},
  ): AuditEntry {
    this.#loadTail();
    if (this.#broken !== undefined) throw new Error(`audit log tail is broken, refusing to append: ${this.#broken}`);
    const at = options.at ?? new Date();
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
    mkdirSync(resolveInside(this.#home, "audit"), { recursive: true, mode: 0o700 });
    const file = resolveInside(this.#home, `audit/${utcDay(at)}.jsonl`);
    appendFileSync(file, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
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
    const file = `${this.#day}.jsonl`;
    if (this.#broken !== undefined) return { kind: "tail", file, reason: this.#broken };
    const aheadMs = this.#tail === undefined ? 0 : Date.parse(this.#tail.ts) - now.getTime();
    return aheadMs > CLOCK_SLACK_MS ? { kind: "clock", file, last: this.#tail!.ts, aheadMs } : undefined;
  }

  /** The hash of the entry with this seq, or undefined when no valid line has it. Read only. */
  hashAt(seq: number): string | undefined {
    for (const day of this.#days()) {
      const { lines } = splitLines(readFileSync(resolveInside(this.#home, `audit/${day}.jsonl`), "utf8"));
      for (const text of lines) {
        const entry = parseEntry(text);
        if (typeof entry !== "string" && entry.seq === seq) return entry.hash;
      }
    }
    return undefined;
  }

  /** Walk every day file in order and return the first failure, or the number of entries checked. */
  verify(): VerifyResult {
    let count = 0;
    let prev = GENESIS;
    for (const day of this.#days()) {
      const { lines, torn } = splitLines(readFileSync(resolveInside(this.#home, `audit/${day}.jsonl`), "utf8"));
      for (const [index, text] of lines.entries()) {
        const line = index + 1;
        const fail = (reason: string): VerifyResult => ({ ok: false, count, day, line, reason });
        if (torn && index === lines.length - 1) return fail("torn last line");
        const entry = parseEntry(text);
        if (typeof entry === "string") return fail(entry);
        if (entry.seq !== count + 1) return fail(`seq is ${entry.seq}, expected ${count + 1}`);
        if (entry.prev !== prev) return fail("prev does not match the previous hash");
        prev = entry.hash;
        count += 1;
      }
    }
    return { ok: true, count };
  }

  #days(): string[] {
    const dir = resolveInside(this.#home, "audit");
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .map((name) => DAY_FILE.exec(name)?.[1])
      .filter((day): day is string => day !== undefined)
      .sort();
  }

  // Find the last entry: the last line of the newest day file that has any content.
  #loadTail(): void {
    this.#tail = undefined;
    this.#broken = undefined;
    for (const day of this.#days().reverse()) {
      const last = lastLine(resolveInside(this.#home, `audit/${day}.jsonl`));
      if (last === undefined) continue;
      this.#day = day;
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
