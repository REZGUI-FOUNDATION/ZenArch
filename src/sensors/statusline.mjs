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
//  - ZENARCH_STATUSLINE_CMD is our own convention (not a Claude Code setting); the adapter (part 1.5) sets
//    it in settings `env` to the user's previous statusLine command. Seen working 13/12/2026 (setup.ts).
//  - ZENARCH_STATUSLINE_TIMEOUT_MS is also ours, for tests only: a cold Git Bash start on a slow CI runner
//    can pass 2 s. Whole milliseconds from 100 to 30000; anything else keeps the 2 s default.
//  - The statusline page says that on Windows Claude Code runs status line commands through Git Bash
//    when it is installed, or through PowerShell when it is absent; elsewhere we use sh, like Claude Code.
//  - https://code.claude.com/docs/en/setup and https://code.claude.com/docs/en/env-vars (read 13/12/2026):
//    CLAUDE_CODE_GIT_BASH_PATH (Windows only) names bash.exe; an invalid path is ignored and Claude Code
//    detects Git Bash itself. How it detects it is not documented: our search (from git.exe on PATH, then
//    the usual install folders) is [TO VERIFY]. We never take a bare `bash` from PATH, which can be WSL's.
//  - [TO VERIFY] whether Claude Code falls back to powershell.exe or pwsh, and with which flags.

import { mkdirSync, writeFileSync, readFileSync, statSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dataHome } from "./observe.mjs";
import { replaceFile } from "./replace-file.mjs";

const MAX_INPUT_BYTES = 1024 * 1024;
const CHILD_TIMEOUT_MS = 2000;

/** The user's command time limit: ZENARCH_STATUSLINE_TIMEOUT_MS when it is a whole number from 100 to 30000, else 2 s. */
export function childTimeoutMs(value = process.env.ZENARCH_STATUSLINE_TIMEOUT_MS) {
  const ms = /^\d{1,5}$/.test(value ?? "") ? Number(value) : NaN;
  return ms >= 100 && ms <= 30000 ? ms : CHILD_TIMEOUT_MS;
}

/** The rate_limits object of a status line payload, or undefined when it is missing or not an object. */
export function extractRateLimits(text) {
  try {
    const parsed = JSON.parse(text);
    const limits = parsed?.rate_limits;
    return limits !== null && typeof limits === "object" && !Array.isArray(limits) ? limits : undefined;
  } catch {
    // silent: no readable limits file: none are shown
    return undefined;
  }
}

/** Save { ts, rate_limits } to <home>/sensors/rate-limits.json (temp file, then rename). */
export function saveRateLimits(home, limits, now = new Date()) {
  const dir = path.join(home, "sensors");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = path.join(dir, `rate-limits.${process.pid}.tmp`);
  writeFileSync(temp, `${JSON.stringify({ ts: now.toISOString(), rate_limits: limits })}\n`, { mode: 0o600 });
  replaceFile(temp, path.join(dir, "rate-limits.json"));
}

const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/;
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/**
 * The few fields of a status line payload the cockpit shows under the chat box (P1-045), or undefined.
 * Allow-list only (same docs page): model.display_name, effort.level, context_window.used_percentage and
 * context_window_size, prompt_cache.warm and expires_at, and (P5-017) cost.total_cost_usd. Never paths,
 * prompts or names. The docs (read 15/12/2026) call total_cost_usd an "Estimated session cost in USD,
 * computed client-side at list price ... May differ from your actual bill", reset by /clear: so ZenArch
 * shows it as an estimate, never as money paid (design docs/design/P5-004-cost-per-agent.md).
 */
export function extractSessionLine(text) {
  try {
    const p = JSON.parse(text);
    if (!SESSION_ID.test(p?.session_id ?? "")) return undefined;
    const model = typeof p.model?.display_name === "string" ? p.model.display_name.slice(0, 60) : undefined;
    const effort = EFFORTS.includes(p.effort?.level) ? p.effort.level : undefined;
    const used = num(p.context_window?.used_percentage);
    const size = num(p.context_window?.context_window_size);
    const warm = typeof p.prompt_cache?.warm === "boolean" ? p.prompt_cache.warm : undefined;
    const expires = num(p.prompt_cache?.expires_at);
    const cost = num(p.cost?.total_cost_usd);
    const costUsd = cost !== undefined && cost >= 0 && cost < 1e6 ? cost : undefined;
    return { session: p.session_id, line: { model, effort, contextPct: used, contextSize: size, cacheWarm: warm, cacheExpiresAt: expires, costUsd } };
  } catch {
    // silent: a line that cannot be read is not saved; the status line must never break
    return undefined;
  }
}

/** Save { ts, ...line } to <home>/sensors/lines/<session>.json (temp file, then rename). */
export function saveSessionLine(home, session, line, now = new Date()) {
  const dir = path.join(home, "sensors", "lines");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = path.join(dir, `${session}.${process.pid}.tmp`);
  writeFileSync(temp, `${JSON.stringify({ ts: now.toISOString(), ...line })}\n`, { mode: 0o600 });
  replaceFile(temp, path.join(dir, `${session}.json`));
}

/** Git Bash for this Windows machine, or undefined. `exists` is injected so tests need no real install. */
export function findGitBash(env = process.env, exists = isFile) {
  const fromEnv = env.CLAUDE_CODE_GIT_BASH_PATH?.trim();
  if (fromEnv && path.win32.isAbsolute(fromEnv) && exists(fromEnv)) return fromEnv;
  const roots = [];
  for (const dir of (env.PATH ?? env.Path ?? "").split(";")) {
    const clean = dir.trim().replace(/^"|"$/g, "");
    if (!clean || !path.win32.isAbsolute(clean) || !exists(path.win32.join(clean, "git.exe"))) continue;
    // Git for Windows puts git.exe in <root>\cmd, <root>\bin or <root>\mingw64\bin.
    const up = path.win32.basename(clean).toLowerCase() === "bin" && path.win32.basename(path.win32.dirname(clean)).toLowerCase() === "mingw64" ? 2 : 1;
    roots.push(up === 2 ? path.win32.dirname(path.win32.dirname(clean)) : path.win32.dirname(clean));
  }
  for (const base of [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, "Programs")]) {
    if (base) roots.push(path.win32.join(base, "Git"));
  }
  for (const root of roots) {
    const bash = path.win32.join(root, "bin", "bash.exe");
    if (exists(bash)) return bash;
  }
  return undefined;
}

/** How to start the user's command: { file, args, shell } for spawn. Windows: Git Bash, else PowerShell; elsewhere sh. */
export function shellFor(command, platform = process.platform, env = process.env, exists = isFile) {
  if (platform !== "win32") return { file: command, args: [], shell: true };
  const bash = findGitBash(env, exists);
  if (bash) return { file: bash, args: ["-c", command], shell: false };
  return { file: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", command], shell: false };
}

function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/**
 * Run the user's own command through Claude Code's shell with the same stdin; resolves to its stdout bytes
 * (empty on any failure). After 2 s (see childTimeoutMs) the whole process tree is killed: on Windows the shell is only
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
    }, childTimeoutMs());
    try {
      const how = shellFor(command);
      child = spawn(how.file, how.args, { shell: how.shell, stdio: ["pipe", "pipe", "ignore"], windowsHide: true, detached: process.platform !== "win32" });
      child.on("error", finish);
      child.on("close", finish);
      child.stdin.on("error", () => {});
      child.stdin.end(input);
      child.stdout.on("data", (chunk) => {
        if (size < MAX_INPUT_BYTES) chunks.push(chunk);
        size += chunk.length;
      });
    } catch {
      // silent: a status line command that cannot start is skipped (finish); the status line must never break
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
    // silent: already gone.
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
  const text = input.toString("utf8");
  const limits = extractRateLimits(text);
  const line = extractSessionLine(text);
  try {
    const home = dataHome();
    if (home !== undefined && limits !== undefined) saveRateLimits(home, limits);
    if (home !== undefined && line !== undefined) saveSessionLine(home, line.session, line.line);
  } catch {
    // silent: the user's line matters more than our copy of the numbers.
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
