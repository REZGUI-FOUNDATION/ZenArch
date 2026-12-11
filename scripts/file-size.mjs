// File-size check (AGENTS.md rule 12): 600 lines is the target, 800 the hard maximum.
// Usage: node scripts/file-size.mjs
// Checks every file tracked by git, skips binary files and the excluded paths below.
// Prints a GitHub warning over the target and an error over the maximum; exits 1 on any error.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const TARGET = 600;
export const MAXIMUM = 800;
// Generated or gathered by scripts, never edited by hand.
const EXCLUDED = [/^CHANGELOG\.md$/, /(^|\/)package-lock\.json$/, /\.lock$/];

/** Number of lines, counted like `wc -l` plus a last line without a newline. Null for binary data. */
export function countLines(buffer) {
  if (buffer.includes(0)) return null;
  let lines = 0;
  for (const byte of buffer) if (byte === 10) lines++;
  if (buffer.length > 0 && buffer[buffer.length - 1] !== 10) lines++;
  return lines;
}

/** "ok", "warn" or "error" for a line count. */
export function verdict(lines) {
  if (lines > MAXIMUM) return "error";
  if (lines > TARGET) return "warn";
  return "ok";
}

function main() {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  let errors = 0;
  let warnings = 0;
  for (const file of files) {
    if (EXCLUDED.some((re) => re.test(file))) continue;
    const lines = countLines(readFileSync(file));
    if (lines === null) continue;
    const level = verdict(lines);
    if (level === "error") {
      console.log(`::error file=${file}::${lines} lines (maximum ${MAXIMUM})`);
      errors++;
    } else if (level === "warn") {
      console.log(`::warning file=${file}::${lines} lines (target ${TARGET}, maximum ${MAXIMUM})`);
      warnings++;
    }
  }
  console.log(`file-size: ${files.length} tracked files, ${warnings} over ${TARGET}, ${errors} over ${MAXIMUM}`);
  process.exitCode = errors > 0 ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
