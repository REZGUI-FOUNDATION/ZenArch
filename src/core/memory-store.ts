// Where Second Brain notes live, and the only code that writes them (task P8-012, design
// docs/design/P8-001-second-brain.md, board Q11: a folder the user picks).
// - The folder is the control document <home>/control/memory.json; only the human source sets it, audited.
//   Until it is set, the Second Brain is off and nothing is read or written.
// - ZenArch writes only <folder>/ZenArch/<note id>.md, through a temp file and a rename.
// - It never writes over a human edit: the sha256 of every write is kept in <home>/control/memory-written.json,
//   and a file whose bytes differ from that hash (or that exists with no record) is left as it is.
// Agents reach this only through `requestAction` (P8-005); this module checks shape, never permission.
import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, statSync, writeSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import { parseNote, printNote, type Note, zenarchMeta } from "./memory-note.ts";
import { resolveInside } from "./paths.ts";
import { replaceFile } from "../sensors/replace-file.mjs";

export const MEMORY_DOC = "memory";
export const WRITTEN_DOC = "memory-written";
export const SUBFOLDER = "ZenArch";
const ID = /^n-[0-9a-f]{8}$/;
const Folder = z.object({ v: z.literal(1), folder: z.string().min(1).max(1000) }).strict();
const Written = z.object({ v: z.literal(1), notes: z.record(z.string().regex(ID), z.string().regex(/^[0-9a-f]{64}$/)) }).strict();

export const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/** Thrown when a write would lose something: a human edit, or a note that is not valid. */
export class MemoryRefused extends Error {
  override name = "MemoryRefused";
}

/** The folder the human picked, or undefined while the Second Brain is off. A damaged document throws. */
export function readMemoryFolder(home: string): string | undefined {
  const raw = readDoc(home, MEMORY_DOC);
  if (raw === undefined) return undefined;
  const parsed = Folder.safeParse(raw);
  if (!parsed.success) throw new Error("the memory folder setting is damaged");
  return parsed.data.folder;
}

/** Set the folder. Only the human; it must be an existing absolute folder. Audited `memory.folder`. */
export function setMemoryFolder(home: string, source: Source, folder: string, now: Date = new Date()): string {
  const audit = new AuditLog(home);
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "memory.refused", detail: { reason: "only the human picks the memory folder" } }, { at: now });
    throw new MemoryRefused(`only the human picks the memory folder, not ${source.kind}`);
  }
  if (!path.isAbsolute(folder) || !existsSync(folder) || !statSync(folder).isDirectory()) throw new Error("the memory folder must be an existing absolute folder");
  const before = readMemoryFolder(home);
  const after = path.resolve(folder);
  const doc = { v: 1, folder: after };
  writeDoc(home, MEMORY_DOC, doc);
  audit.append({ actor: who, action: "memory.folder", detail: { before: before ?? null, after } }, { at: now });
  return after;
}

function written(home: string): Record<string, string> {
  const raw = readDoc(home, WRITTEN_DOC);
  if (raw === undefined) return {};
  const parsed = Written.safeParse(raw);
  if (!parsed.success) throw new Error("the record of written notes is damaged");
  return parsed.data.notes;
}

function notePath(home: string, id: string): string {
  if (!ID.test(id)) throw new Error(`invalid note id: ${JSON.stringify(id)}`);
  const folder = readMemoryFolder(home);
  if (folder === undefined) throw new MemoryRefused("the Second Brain is off: no memory folder is set");
  return resolveInside(folder, `${SUBFOLDER}/${id}.md`);
}

const readText = (file: string): string | undefined => (existsSync(file) ? readFileSync(file, "utf8") : undefined);

/** A note ZenArch can read, with the hash of its bytes; undefined when the file does not exist. */
export function readMemoryNote(home: string, id: string): { text: string; sha: string; note: Note } | undefined {
  const text = readText(notePath(home, id));
  if (text === undefined) return undefined;
  const parsed = parseNote(text);
  if (!parsed.ok) throw new MemoryRefused(`note ${id} cannot be read: ${parsed.problems.join("; ")}`);
  return { text, sha: sha256(text), note: parsed.note };
}

/** Write one note. Returns the hashes before (null for a new note) and after, for the audit line of the caller. */
export function writeMemoryNote(home: string, note: Note): { id: string; before: string | null; after: string; previous?: string } {
  const meta = zenarchMeta(note.meta);
  if (!meta.ok) throw new MemoryRefused(`not a ZenArch note: ${meta.problems.join("; ")}`);
  const id = meta.meta.id;
  const file = notePath(home, id);
  const text = printNote(note);
  const check = parseNote(text);
  if (!check.ok) throw new MemoryRefused(check.problems.join("; "));
  const record = written(home);
  const current = readText(file);
  const before = current === undefined ? null : sha256(current);
  if (current !== undefined && record[id] !== before) throw new MemoryRefused(`note ${id} was changed outside ZenArch; it is left as it is`);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fd = openSync(tmp, "w", 0o600);
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  replaceFile(tmp, file);
  const after = sha256(text);
  const next = { v: 1, notes: { ...record, [id]: after } };
  writeDoc(home, WRITTEN_DOC, next);
  return current === undefined ? { id, before, after } : { id, before, after, previous: current };
}
