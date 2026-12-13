// StatusLine wrapper: saves the subscription rate limits Claude Code reports and stays invisible.
// Claude Code runs this as the `statusLine` command and sends session JSON on stdin. If that JSON has
// a `rate_limits` object, ONLY that object plus a timestamp is saved to <home>/sensors/rate-limits.json
// (temp file, then rename; owner-only). Then the user's own status line command, if given, runs with the
// same stdin and its stdout is passed through byte for byte. No own command: nothing is printed.
// It never fails: any error is swallowed and the exit code is always 0. It never uses the network.
// Plain ES module, no dependencies (shares dataHome() with observe.mjs).
// Docs used (read 13/12/2026): https://code.claude.com/docs/en/statusline
//  - stdin JSON has `session_id`, `transcript_path`, and `rate_limits` with `five_hour` and `seven_day`
//    (each `used_percentage` 0-100 and `resets_at` in Unix epoch seconds), plus `spend_limit` behind a
//    gateway. `rate_limits` appears only for claude.ai Pro/Max/Ultra, only after the first API response,
//    and each window may be absent. The docs say Claude Code cancels a still-running script on a new update.
//  - [TO VERIFY] ZENARCH_STATUSLINE_CMD is our own convention (not a Claude Code setting); the adapter
//    (part 1.5) will set it to the user's previous statusLine command when it installs this wrapper.
//  - [TO VERIFY] that the user's command is always run through a shell by Claude Code (we use the
//    platform shell: sh on POSIX, cmd.exe on Windows).

import { mkdirSync, renameSync, writeFileSync, readFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dataHome } from "./observe.mjs";

const MAX_INPUT_BYTES = 1024 * 1024;
const CHILD_TIMEOUT_MS = 2000;

/** The rate_limits object of a status line payload, or undefined when it is missing or not an object. */
export function extractRateLimits(text) {
  try {
    const parsed = JSON.parse(text);
    const limits = parsed?.rate_limits;
    return limits !== null && typeof limits === "object" && !Array.isArray(limits) ? limits : undefined;
  } catch {
    return undefined;
  }
}

/** Save { ts, rate_limits } to <home>/sensors/rate-limits.json (temp file, then rename). */
export function saveRateLimits(home, limits, now = new Date()) {
  const dir = path.join(home, "sensors");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = path.join(dir, `rate-limits.${process.pid}.tmp`);
  writeFileSync(temp, `${JSON.stringify({ ts: now.toISOString(), rate_limits: limits })}\n`, { mode: 0o600 });
  renameSync(temp, path.join(dir, "rate-limits.json"));
}

/**
 * Run the user's own command through the shell with the same stdin; resolves to its stdout bytes
 * (empty on any failure). After 2 s the whole process tree is killed: on Windows the shell is only
 * the parent of the real program, so killing the shell alone would leave the pipe open.
 */
export function runUserCommand(command, input) {
  if (!command) return Promise.resolve(Buffer.alloc(0));
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let done = false;
    let child;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child?.stdout?.destroy();
      resolve(Buffer.concat(chunks));
    };
    const timer = setTimeout(() => {
      killTree(child);
      finish();
    }, CHILD_TIMEOUT_MS);
    try {
      child = spawn(command, { shell: true, stdio: ["pipe", "pipe", "ignore"], windowsHide: true, detached: process.platform !== "win32" });
      child.on("error", finish);
      child.on("close", finish);
      child.stdin.on("error", () => {});
      child.stdin.end(input);
      child.stdout.on("data", (chunk) => {
        if (size < MAX_INPUT_BYTES) chunks.push(chunk);
        size += chunk.length;
      });
    } catch {
      finish();
    }
  });
}

function killTree(child) {
  try {
    if (!child?.pid) return;
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true });
    else process.kill(-child.pid, "SIGKILL");
  } catch {
    // Already gone.
  }
}

function readStdin() {
  try {
    // fd 0 read to the end; the payload is small and Claude Code closes the pipe after writing it.
    return readFileSync(0).subarray(0, MAX_INPUT_BYTES);
  } catch {
    return Buffer.alloc(0);
  }
}

async function main() {
  const input = readStdin();
  const limits = extractRateLimits(input.toString("utf8"));
  if (limits !== undefined) {
    try {
      const home = dataHome();
      if (home !== undefined) saveRateLimits(home, limits);
    } catch {
      // The user's line matters more than our copy of the numbers.
    }
  }
  const out = await runUserCommand(process.env.ZENARCH_STATUSLINE_CMD, input);
  if (out.length > 0) process.stdout.write(out);
  process.exitCode = 0;
}

// Run only as a script, not when a test imports the helpers.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    process.exitCode = 0;
  });
}
