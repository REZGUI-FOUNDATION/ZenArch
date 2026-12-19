// Observer hook: a Claude Code command hook that records what happened and never gets in the way.
// Reads the hook JSON on stdin (at most 1 MB), redacts secrets, shortens long strings, appends ONE
// journal line to <home>/events/<UTC day>.jsonl (same record format as src/core/journal.ts) and
// refreshes <home>/sensors/heartbeat.json. Read-only toward the agent: it prints nothing, always
// exits 0 and gives up after 2 s. It never touches the network and never calls the ZenArch server.
// Plain ES module with no dependencies (Claude Code runs it as `node observe.mjs`); it does not
// import paths.ts or journal.ts, so the few path rules they enforce are repeated here on purpose.
// Docs used (read 13/12/2026):
//  - https://code.claude.com/docs/en/hooks : common stdin fields `session_id`, `transcript_path`, `cwd`,
//    `permission_mode`, `hook_event_name` (event names are PascalCase, e.g. PreToolUse); tool events add
//    `tool_name`, `tool_input`, `tool_use_id`, PostToolUse adds `tool_response`. Command hooks accept
//    `async: true` (runs in the background) and `timeout` (seconds); installing them is part 1.5, not here.
//  - [TO VERIFY] that stdin is always closed by Claude Code after the JSON; the 2 s timer covers the case.
//  - [TO VERIFY] the maximum size of a hook payload; a larger one is cut at 1 MB and recorded as an error.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { appendLine } from "./append-line.mjs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { redact, redactDeep } from "./secrets.mjs";
import { writtenSecret } from "./written-secrets.mjs";
import { replaceFile } from "./replace-file.mjs";

const MAX_INPUT_BYTES = 1024 * 1024;
const MAX_STRING = 2000;
const TIMEOUT_MS = 2000;

/** The data root: ZENARCH_HOME when it is an absolute path, else ~/.zenarch. */
export function dataHome(env = process.env, userHome = homedir()) {
  const fromEnv = env.ZENARCH_HOME?.trim();
  const absolute = process.platform === "win32" ? /^([a-zA-Z]:[\\/]|[\\/]{2}[^\\/])/.test(fromEnv ?? "") : path.isAbsolute(fromEnv ?? "");
  if (!fromEnv) return path.join(userHome, ".zenarch");
  // A relative ZENARCH_HOME is a mistake: write nothing rather than write somewhere unexpected.
  return absolute ? path.resolve(fromEnv) : undefined;
}

/** The journal type for a hook event name: PreToolUse -> hook.pre-tool-use. Always matches the journal's type rule. */
export function eventType(name) {
  const kebab = String(name ?? "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return /^[a-z]/.test(kebab) ? `hook.${kebab}` : "hook.unknown";
}

/** Copy of a value where every string longer than 2000 characters is cut, with a marker saying how much was dropped. */
export function truncateStrings(value, depth = 0) {
  if (typeof value === "string") {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}...[truncated ${value.length - MAX_STRING} chars]` : value;
  }
  if (value === null || typeof value !== "object" || depth > 50) return value;
  if (Array.isArray(value)) return value.map((item) => truncateStrings(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, truncateStrings(v, depth + 1)]));
}

/**
 * Board decision of 19/12/2026: the journal keeps only the shape of `tool_response` (PostToolUse), not its text.
 * No reader in ZenArch uses the text, and it was about half of the journal. Kept: its size in bytes, its top-level
 * keys and the yes/no and number fields among them (for example a success flag or an exit code).
 */
export function trimResponse(parsed) {
  if (!Object.hasOwn(parsed, "tool_response")) return parsed;
  const response = parsed.tool_response;
  const summary = { trimmed: true, bytes: Buffer.byteLength(JSON.stringify(response) ?? "") };
  if (response !== null && typeof response === "object" && !Array.isArray(response)) {
    summary.keys = Object.keys(response).slice(0, 20);
    for (const [key, value] of Object.entries(response).slice(0, 20)) {
      if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) summary[key] = value;
    }
  }
  return { ...parsed, tool_response: summary };
}

/** Turn the raw stdin text into { type, data, session, event }. Bad input gives a minimal event with an error note. */
export function buildEvent(text, tooBig) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    const error = tooBig ? `input over ${MAX_INPUT_BYTES} bytes, cut` : "input is not valid JSON";
    return { type: "hook.unknown", data: { error, bytes: Buffer.byteLength(text) }, session: undefined, event: "unknown" };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { type: "hook.unknown", data: { error: "input is not a JSON object" }, session: undefined, event: "unknown" };
  }
  const data = truncateStrings(redactDeep(trimResponse(parsed)).value);
  const event = typeof parsed.hook_event_name === "string" ? parsed.hook_event_name.slice(0, 100) : "unknown";
  const session = typeof parsed.session_id === "string" ? parsed.session_id.slice(0, 200) : undefined;
  return { type: eventType(event), data, session, event };
}

/** Write the event line and the heartbeat under `home`. Throws on file errors (the caller swallows them). */
export function record(home, built, now = new Date()) {
  const eventsDir = path.join(home, "events");
  const sensorsDir = path.join(home, "sensors");
  mkdirSync(eventsDir, { recursive: true, mode: 0o700 });
  mkdirSync(sensorsDir, { recursive: true, mode: 0o700 });
  const entry = { v: 1, id: randomUUID(), ts: now.toISOString(), type: built.type, source: "claude-code", data: built.data };
  // The day comes from toISOString(), so the file name can never hold ".." or a separator.
  appendLine(path.join(eventsDir, `${entry.ts.slice(0, 10)}.jsonl`), `${JSON.stringify(entry)}\n`);
  const beat = { ts: entry.ts, event: built.event };
  if (built.session !== undefined) beat.session_id = built.session;
  const temp = path.join(sensorsDir, `heartbeat.${process.pid}.tmp`);
  writeFileSync(temp, `${JSON.stringify(beat)}\n`, { mode: 0o600 });
  replaceFile(temp, path.join(sensorsDir, "heartbeat.json"));
}

function logError(home, error) {
  try {
    const dir = path.join(home, "sensors");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const message = redact(String(error?.message ?? error).slice(0, 300)).text.replace(/\s+/g, " ");
    appendFileSync(path.join(dir, "errors.log"), `${new Date().toISOString()} observe: ${message}\n`, { mode: 0o600 });
  } catch {
    // silent: nothing left to do: the hook must stay silent.
  }
}

function main() {
  setTimeout(() => process.exit(0), TIMEOUT_MS).unref();
  const chunks = [];
  let size = 0;
  let tooBig = false;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    const home = dataHome();
    if (home === undefined) process.exit(0);
    try {
      const built = buildEvent(Buffer.concat(chunks).toString("utf8"), tooBig);
      record(home, built);
      // P4-043: a file the agent just wrote that holds a secret gets one more line (path and kinds only).
      const found = writtenSecret(built.data);
      if (found !== undefined) record(home, { type: "secret.written", data: found, session: built.session, event: "secret.written" });
    } catch (error) {
      logError(home, error);
    }
    process.exit(0);
  };
  process.stdin.on("data", (chunk) => {
    const room = MAX_INPUT_BYTES - size;
    if (chunk.length > room) {
      chunks.push(chunk.subarray(0, Math.max(room, 0)));
      tooBig = true;
      process.stdin.destroy();
      finish();
      return;
    }
    chunks.push(chunk);
    size += chunk.length;
  });
  process.stdin.on("end", finish);
  process.stdin.on("error", finish);
}

// Run only as a script, not when a test imports the helpers (import.meta.main needs Node 24.2+).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
