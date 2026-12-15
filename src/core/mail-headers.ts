// Mail headers from local files (task P9-003, design docs/design/P9-001-life-dashboard.md): From, Subject and
// Date only, from `.eml` files in a folder or from one mbox file that the human picked. A body is never read here,
// kept, indexed or logged. Encoded words (RFC 2047) are decoded for UTF-8 and ISO-8859-1; others are left as they
// are. Read only: nothing is written, moved or deleted. Mail headers are S2 (P4-029): they are never sent.
import { closeSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import path from "node:path";
import type { Label } from "./sensitivity.ts";

export const MAIL_LABEL: Label = Object.freeze({ level: "S2", reason: "mail header" });
export interface MailHeader { from: string; subject: string; date?: string }

/** Only this much of each file is read: enough for the headers, never the whole body. */
export const HEAD_BYTES = 64 * 1024;
export const MAX_FILES = 5_000;
const MAX_FIELD = 300;

const latin1 = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");

/** Decode RFC 2047 encoded words in a header value (UTF-8 and ISO-8859-1, B and Q). Pure. */
export function decodeWords(value: string): string {
  return value
    .replace(/(=\?[^?]+\?[bBqQ]\?[^?]*\?=)\s+(?==\?)/g, "$1")
    .replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (word, charset: string, enc: string, text: string) => {
      const cs = charset.toLowerCase().split("*")[0];
      const decoder = cs === "utf-8" ? utf8 : cs === "iso-8859-1" || cs === "latin1" ? latin1 : undefined;
      if (!decoder) return word;
      const bytes = enc.toUpperCase() === "B"
        ? Buffer.from(text, "base64")
        : Buffer.from(text.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))), "latin1");
      return decoder.decode(bytes);
    });
}

const clean = (v: string): string => decodeWords(v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_FIELD);

/** From, Subject and Date of one message; the text may hold the body, which is not read past the blank line. Pure. */
export function readHeaders(text: string): MailHeader {
  const end = text.search(/\r?\n\r?\n/);
  const head = (end < 0 ? text : text.slice(0, end)).replace(/\r?\n[ \t]+/g, " ");
  const fields: Record<string, string> = {};
  for (const line of head.split(/\r?\n/)) {
    const m = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    const name = m?.[1]?.toLowerCase();
    if (name && (name === "from" || name === "subject" || name === "date") && fields[name] === undefined) fields[name] = m![2]!;
  }
  const out: MailHeader = { from: clean(fields["from"] ?? ""), subject: clean(fields["subject"] ?? "") };
  const t = Date.parse(fields["date"] ?? "");
  if (Number.isFinite(t)) out.date = new Date(t).toISOString();
  return out;
}

/** The messages of an mbox text: each starts with a "From " line at the start of the text or after a blank line. Pure. */
export function splitMbox(text: string): string[] {
  const parts = text.replace(/\r\n/g, "\n").split(/(?:^|\n\n)From [^\n]*\n/);
  return parts.filter((p) => p.trim() !== "");
}

function readHead(file: string): string {
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(HEAD_BYTES);
    const n = readSync(fd, buf, 0, HEAD_BYTES, 0);
    return utf8.decode(buf.subarray(0, n));
  } finally {
    closeSync(fd);
  }
}

/**
 * Headers of the newest `.eml` files of one folder (not its subfolders), at most MAX_FILES by change time.
 * Links are not followed; a file that cannot be read is counted in `skipped`.
 */
export function listEmlHeaders(folder: string): { mail: MailHeader[]; skipped: number } {
  const files: { file: string; mtime: number }[] = [];
  let skipped = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".eml")) continue;
    const file = path.join(folder, entry.name);
    try { files.push({ file, mtime: statSync(file).mtimeMs }); } catch { skipped++; }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  skipped += Math.max(0, files.length - MAX_FILES);
  const mail: MailHeader[] = [];
  for (const { file } of files.slice(0, MAX_FILES)) {
    try { mail.push(readHeaders(readHead(file))); } catch { skipped++; }
  }
  return { mail, skipped };
}

/** An mbox file larger than this is not read at all; the result says so. */
export const MAX_MBOX = 32 * 1024 * 1024;

/** Headers of every message in one mbox file, newest last as stored. Bodies are parsed past and dropped. */
export function listMboxHeaders(file: string): { mail: MailHeader[]; skipped: number; tooLarge?: true } {
  const size = statSync(file).size;
  if (size > MAX_MBOX) return { mail: [], skipped: 0, tooLarge: true };
  const fd = openSync(file, "r");
  let text: string;
  try {
    const buf = Buffer.alloc(size);
    text = utf8.decode(buf.subarray(0, readSync(fd, buf, 0, size, 0)));
  } finally {
    closeSync(fd);
  }
  const messages = splitMbox(text);
  return { mail: messages.slice(-MAX_FILES).map(readHeaders), skipped: Math.max(0, messages.length - MAX_FILES) };
}
