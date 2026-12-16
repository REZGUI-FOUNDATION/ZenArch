// <home>/logs/server.log: what the server says when no terminal shows it (#169). Rotated once at 1 MB.
import { mkdirSync, openSync, renameSync, statSync } from "node:fs";
import path from "node:path";

const LOG_LIMIT = 1024 * 1024;

export function logFile(home: string): string {
  return path.join(home, "logs", "server.log");
}

/** The log, open for appending. The caller closes the descriptor. */
export function openLog(home: string): number {
  const file = logFile(home);
  mkdirSync(path.dirname(file), { recursive: true });
  try {
    if (statSync(file).size > LOG_LIMIT) renameSync(file, `${file}.1`);
  } catch {
    // No log yet.
  }
  return openSync(file, "a");
}
