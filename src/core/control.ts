// Control state (P3-007): what ZenArch or the human decided, kept apart from the rebuildable index.
// Files in <home>/control/ only, owner-only, nowhere else:
//   <name>.json    one JSON document with a `v` field, written with a temp file and a rename, so a crash
//                  leaves the old or the new document, never half of one (small state: limits, autonomy)
//   <name>.jsonl   one append-only record log; the current state is a pure fold of it (tasks, locks, receipts)
// The index rebuild never reads or writes this folder. No secret is ever stored here.
import { appendFileSync, chmodSync, closeSync, fsyncSync, mkdirSync, openSync, readFileSync, writeSync } from "node:fs";
import { withAppendLock } from "./append-lock.ts";
import { keepCopy } from "./control-copies.ts";
import { resolveInside } from "./paths.ts";
import { replaceFile } from "../sensors/replace-file.mjs";

export const CONTROL_DIR = "control";
/** Document and log names are fixed by the core; no request picks a path. */
const NAME = /^[a-z][a-z0-9-]{0,31}$/;
const SOURCE_KINDS: ReadonlySet<string> = new Set(["human", "agent", "automation", "device"]);

/** Who asked (ENTITY-MODEL, section 3). */
export interface Source { kind: "human" | "agent" | "automation" | "device"; id?: string }

/** One line of a record log. */
export interface ControlRecord { v: 1; seq: number; ts: string; source: Source; op: string; id: string; data?: unknown }

export interface ReadRecords {
  records: ControlRecord[];
  /** Lines that were skipped, with their line number and why; empty when the log is sound. */
  problems: string[];
}

function controlPath(home: string, name: string, ext: ".json" | ".jsonl" | ".json.tmp"): string {
  if (!NAME.test(name)) throw new Error(`invalid control name: ${JSON.stringify(name)}`);
  return resolveInside(home, `${CONTROL_DIR}/${name}${ext}`);
}

function ensureDir(home: string): void {
  const dir = resolveInside(home, CONTROL_DIR);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
}

function isSource(v: unknown): v is Source {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  return typeof s["kind"] === "string" && SOURCE_KINDS.has(s["kind"]) && (s["id"] === undefined || typeof s["id"] === "string");
}

/** The record in one line, or undefined when it is not a valid record. Pure. */
export function parseRecord(line: string): ControlRecord | undefined {
  let v: unknown;
  try {
    v = JSON.parse(line);
  } catch {
    // silent: a line that is not a record gives undefined; the reader counts it as damaged
    return undefined;
  }
  if (typeof v !== "object" || v === null) return undefined;
  const r = v as Record<string, unknown>;
  const { seq, ts, op, id } = r;
  if (r["v"] !== 1 || typeof seq !== "number" || !Number.isInteger(seq) || seq < 1) return undefined;
  if (typeof ts !== "string" || typeof op !== "string" || typeof id !== "string" || !isSource(r["source"])) return undefined;
  return r as unknown as ControlRecord;
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
}

/** The records of a log, oldest first. A torn last line (a crash during an append) is skipped and reported. */
export function readRecords(home: string, name: string): ReadRecords {
  return parseRecords(readText(controlPath(home, name, ".jsonl")) ?? "");
}

/** The records in the text of a log. Pure. */
function parseRecords(text: string): ReadRecords {
  const lines = text.split("\n");
  const torn = lines.pop() ?? ""; // "" when the file ends with a newline, as every complete append does
  const out: ReadRecords = { records: [], problems: [] };
  lines.forEach((line, i) => {
    if (line.trim() === "") return;
    const r = parseRecord(line);
    const last = out.records.at(-1)?.seq ?? 0;
    if (r === undefined) out.problems.push(`line ${i + 1}: not a valid record`);
    else if (r.seq <= last) out.problems.push(`line ${i + 1}: seq ${r.seq} does not follow ${last}`);
    else out.records.push(r);
  });
  if (torn.trim() !== "") out.problems.push(`line ${lines.length + 1}: torn last line skipped`);
  return out;
}

/**
 * Append one record to a log and return it. `seq` is one more than the last valid record. The read of the last
 * seq and the append run under a lock across processes (append-lock.ts), so two writers never share a seq.
 */
export function appendRecord(home: string, name: string, input: { source: Source; op: string; id: string; data?: unknown }, now: Date = new Date()): ControlRecord {
  if (!isSource(input.source)) throw new Error("invalid source");
  const file = controlPath(home, name, ".jsonl");
  ensureDir(home);
  return withAppendLock(`${file}.lock`, () => {
    const before = readText(file) ?? "";
    const seq = (parseRecords(before).records.at(-1)?.seq ?? 0) + 1;
    const record: ControlRecord = { v: 1, seq, ts: now.toISOString(), source: input.source, op: input.op, id: input.id, ...(input.data === undefined ? {} : { data: input.data }) };
    // A torn last line stays as it was and is reported by readRecords; the new record starts on its own line.
    const lead = before !== "" && !before.endsWith("\n") ? "\n" : "";
    appendFileSync(file, `${lead}${JSON.stringify(record)}\n`, { mode: 0o600 });
    chmodSync(file, 0o600);
    return record;
  });
}

/** A document that is there but is not one JSON object (P4-064). Never read as empty, never written over. */
export class DamagedDocument extends Error {
  override name = "DamagedDocument";
  readonly doc: string;
  constructor(doc: string) {
    super(`${CONTROL_DIR}/${doc}.json is damaged: it is not valid JSON. ZenArch leaves it as it is and changes nothing in it. Restore it from a backup.`);
    this.doc = doc;
  }
}

/**
 * The parsed document, or undefined when the file is missing. Throws DamagedDocument when the file is there but is
 * not one JSON object: the caller must not take it for "not set". The caller checks the fields and `v`.
 */
export function readDoc(home: string, name: string): unknown {
  const text = readText(controlPath(home, name, ".json"));
  if (text === undefined) return undefined;
  const value = parseDoc(text);
  if (value === undefined) throw new DamagedDocument(name);
  return value;
}

/** The text as one JSON object, or undefined when it is not one. Pure; shared with the health check (P6-095). */
export function parseDoc(text: string): object | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value : undefined;
  } catch {
    // silent: text that is not one JSON object gives undefined; every caller treats it as damaged (DamagedDocument)
    return undefined;
  }
}

/** Write a document whole: a temp file, flushed, then renamed over the old one. A damaged old one is never replaced. */
export function writeDoc(home: string, name: string, value: { v: number }): void {
  readDoc(home, name); // every writer passes here, so no caller can drop what a damaged file still holds
  const text = `${JSON.stringify(value, null, 2)}\n`;
  const tmp = controlPath(home, name, ".json.tmp");
  ensureDir(home);
  const fd = openSync(tmp, "w", 0o600);
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  chmodSync(tmp, 0o600);
  replaceFile(tmp, controlPath(home, name, ".json"));
  keepCopy(home, name, text); // for a repair, should this file be damaged later (P6-098)
}
