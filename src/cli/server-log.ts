// <home>/logs/server.log: what the server says when no terminal shows it (#169). Rotated once at 1 MB.
import { chmodSync, closeSync, fstatSync, mkdirSync, openSync, readSync, renameSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { redact } from "../sensors/secrets.mjs";

const LOG_LIMIT = 1024 * 1024;
const TAIL_BYTES = 64 * 1024;

export function logFile(home: string): string {
  return path.join(home, "logs", "server.log");
}

/** The log, open for appending, owner-only on POSIX: it holds the start address with its token. The caller closes the descriptor. */
export function openLog(home: string): number {
  const file = logFile(home);
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  try {
    if (statSync(file).size > LOG_LIMIT) renameSync(file, `${file}.1`);
  } catch {
    // silent: no log yet.
  }
  const fd = openSync(file, "a", 0o600);
  try {
    chmodSync(file, 0o600); // a log made by an older version
  } catch {
    // silent: not ours to change: the log still works.
  }
  return fd;
}

/**
 * The last lines of the log, fit to show on a page (P6-094): secrets out (the scanner of the sensors, and the token of
 * the start address), no control characters, the user folder as "~", long lines cut. The whole tail is cleaned before
 * the lines are picked, so a secret over several lines is seen whole.
 */
export function tailLog(home: string, count = 20): string[] {
  let text: string;
  try {
    const fd = openSync(logFile(home), "r");
    try {
      const size = fstatSync(fd).size;
      const buffer = Buffer.alloc(Math.min(size, TAIL_BYTES));
      readSync(fd, buffer, 0, buffer.length, size - buffer.length);
      text = buffer.toString("utf8");
    } finally {
      closeSync(fd);
    }
  } catch {
    return [];
  }
  return cleanLines(text, homedir()).slice(-count);
}

/** Pure. */
export function cleanLines(text: string, userHome: string): string[] {
  const clean = redact(stripVTControlCharacters(text)).text.replace(/([?&]token=)[^\s&"'#]+/g, "$1[REDACTED]");
  const homes = [...new Set([userHome, userHome.replaceAll("\\", "/")])].filter((h) => h.length > 3);
  return clean
    .split(/\r?\n/)
    .map((l) => homes.reduce((s, h) => s.replaceAll(h, "~"), l).replace(/\p{Cc}/gu, " ").trimEnd())
    .filter((l) => l !== "")
    .map((l) => (l.length > 300 ? `${l.slice(0, 300)}...` : l));
}
