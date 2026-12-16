// Installs (and removes) the ZenArch sensors in Claude Code's user settings.json, as a plan first.
// Pure functions build the new settings from the old without touching the input; two small file
// helpers read and write the file (backup first, atomic write). Nothing here runs `claude`, uses the
// network or reads credentials. Other keys and other hooks are kept exactly as they are.
// Docs used (read 13/12/2026):
//  - https://code.claude.com/docs/en/hooks : settings shape event -> matcher group -> `hooks` handlers
//    `{ type: "command", command, async, timeout }`; `timeout` is in seconds; `async: true` (command hooks
//    only) runs in the background; matcher "*", "" or omitted matches all; UserPromptSubmit, Stop and
//    other events ignore a matcher. Event names are PascalCase (list in OBSERVED_EVENTS). The default
//    shell is Git Bash on Windows (PowerShell when Git Bash is missing) and sh elsewhere.
//  - https://code.claude.com/docs/en/statusline : `statusLine: { type: "command", command, padding }`
//    (padding optional); other optional fields such as `refreshInterval` exist and are kept as they are.
//  - https://code.claude.com/docs/en/settings : the user file is ~/.claude/settings.json; the `env` key sets
//    environment variables for every session; settings files are strict JSON (no comments).
//  - Verified 13/12/2026 on Windows 11 with Git Bash (real install by `zenarch setup --yes`): the
//    `node "<script>"` hook runs; the running session picked up the new hooks without a restart; every tool
//    call appended a line to <home>/events/<UTC day>.jsonl and refreshed <home>/sensors/heartbeat.json.
//    [TO VERIFY] the same command under PowerShell (Windows without Git Bash) and under sh (macOS, Linux).
//  - Verified 13/12/2026 in a terminal `claude` session on Windows 11 with Git Bash: ZENARCH_STATUSLINE_CMD in
//    `env` reaches the status line process; the user's own status line still showed, and the wrapper wrote
//    <home>/sensors/rate-limits.json (five_hour and seven_day). The desktop app's Code tab runs no status line.
//  - StopFailure, PermissionDenied and SubagentStart were added 13/12/2026 for the status reducer (part 1.6):
//    StopFailure runs instead of Stop when a turn ends on an API error (`error` field); PermissionDenied when
//    the auto mode classifier denies a tool call; SubagentStart when a subagent starts (`agent_id`, `agent_type`).

import { randomBytes } from "node:crypto";
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { replaceFile } from "../../sensors/replace-file.mjs";

export interface SensorPaths {
  observe: string;
  statusline: string;
  /** The file-lock hook (P3-046); installed when given (board answer Q7, 15/12/2026: installed and on). */
  lock?: string;
  /** The decision hook (P2-011): permission requests also show as cards in Needs you. Installed when given. */
  decide?: string;
}

type Json = Record<string, unknown>;

const SENSORS_DIR = fileURLToPath(new URL("../../sensors/", import.meta.url));
// Our exact command form: node "<anything>/src|dist/sensors/observe|statusline|lock|decide.mjs" and nothing else
// (src in a checkout, dist in an installed package).
const OURS = /^node "([^"]*)[\\/](?:src|dist)[\\/]sensors[\\/](observe|statusline|lock|decide)\.mjs"$/;
type Script = "observe" | "statusline" | "lock" | "decide";
/** What the list of changes calls each hook. */
const LABEL = { observe: "observer", statusline: "status line", lock: "lock", decide: "decision" } as const;
/** The lock hook guards file edits only (tool names from https://code.claude.com/docs/en/hooks, read 15/12/2026). */
export const LOCK_MATCHER = "Edit|Write|NotebookEdit";
/** Seconds before Claude Code ends the decision hook: above its longest wait (120 s), so it always ends by itself. */
export const DECIDE_TIMEOUT_S = 130;
const SAVED_KEY = "ZENARCH_STATUSLINE_CMD";
/** The one tool the cockpit chat needs without a prompt: the reply tool, never a wildcard, never other tools.
 *  Rule form mcp__<server>__<tool> in permissions.allow (Claude Code permissions docs) [TO VERIFY page URL]. */
export const REPLY_RULE = "mcp__zenarch__zenarch_reply";
/** The same tool when ZenArch runs as the Claude Code plugin `zenarch` (prefix mcp__plugin_<plugin>_<server>__, seen live
 *  in a session transcript, 14/12/2026). */
export const PLUGIN_REPLY_RULE = "mcp__plugin_zenarch_zenarch__zenarch_reply";
export const REPLY_RULES: readonly string[] = [REPLY_RULE, PLUGIN_REPLY_RULE];
/** Events whose matcher the docs say is honoured (tool and permission events); the others ignore it. */
const MATCHER_EVENTS = new Set(["PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionRequest"]);

/** Event names exactly as listed on https://code.claude.com/docs/en/hooks (read 13/12/2026). */
export const OBSERVED_EVENTS: readonly string[] = [
  "SessionStart",
  "SessionEnd",
  "UserPromptSubmit",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "PostToolUseFailure",
  "Notification",
  "Stop",
  "SubagentStart",
  "SubagentStop",
  "StopFailure",
  "PermissionDenied",
  "PreCompact",
];

const slash = (p: string): string => p.replace(/\\/g, "/");

/** Absolute paths: this Node binary and the sensor scripts of this checkout. */
export function defaultSensorPaths(): SensorPaths {
  return {
    observe: slash(path.join(SENSORS_DIR, "observe.mjs")),
    statusline: slash(path.join(SENSORS_DIR, "statusline.mjs")),
    lock: slash(path.join(SENSORS_DIR, "lock.mjs")),
    decide: slash(path.join(SENSORS_DIR, "decide.mjs")),
  };
}

/** True only for our exact command form; a foreign command that merely mentions the path is not ours. */
export function isOurs(command: unknown): boolean {
  return typeof command === "string" && OURS.test(command.trim());
}

const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);
const quoted = (script: string): string => `node "${slash(script)}"`;

/** Which of our scripts a command runs, if it is ours. */
function scriptOf(command: unknown): Script | undefined {
  return typeof command === "string" ? (OURS.exec(command.trim())?.[2] as Script | undefined) : undefined;
}

/** The script files that our hook entries name, one per entry. */
export function ourScripts(settings: Json): string[] {
  const hooks = isObject(settings["hooks"]) ? settings["hooks"] : {};
  return Object.values(hooks).flatMap((groups) => (Array.isArray(groups) ? groups : [])).flatMap((g) => ourHandlers(g) as Json[]).map((h) => String(h["command"]).trim().slice(6, -1));
}

/** Our handlers inside one matcher group; with `script`, only those that run it. */
function ourHandlers(group: unknown, script?: Script): unknown[] {
  const list = isObject(group) ? group["hooks"] : undefined;
  return Array.isArray(list) ? list.filter((h) => isObject(h) && isOurs(h["command"]) && (script === undefined || scriptOf(h["command"]) === script)) : [];
}

/** Add or update a hook whose answer decides (the lock, the decision hook) on one event: never async. */
function installSync(hooks: Json, event: string, script: "lock" | "decide", command: string, timeout: number, matcher: string | undefined, changes: string[]): void {
  const label = LABEL[script];
  const groups = hooks[event];
  if (groups !== undefined && !Array.isArray(groups)) throw new Error(`settings hooks.${event} is not a list; fix it by hand first`);
  const list: unknown[] = Array.isArray(groups) ? groups : [];
  const existing = list.flatMap((g) => ourHandlers(g, script)) as Json[];
  if (existing.length > 0) {
    const stale = existing.filter((h) => h["command"] !== command);
    for (const h of stale) h["command"] = command;
    if (stale.length > 0) changes.push(`update ${event} ${label} hook path`);
    return;
  }
  const handler = { type: "command", command, timeout };
  list.push(matcher === undefined ? { hooks: [handler] } : { matcher, hooks: [handler] });
  hooks[event] = list;
  changes.push(`add ${event} ${label} hook`);
}

/** Build the settings with our hooks and status line added. Never mutates the input. */
export function planInstall(settings: Json, paths: SensorPaths): { next: Json; changes: string[] } {
  const next = structuredClone(settings);
  const changes: string[] = [];

  if (next["hooks"] !== undefined && !isObject(next["hooks"])) throw new Error('settings "hooks" is not an object; fix it by hand first');
  const hooks: Json = isObject(next["hooks"]) ? next["hooks"] : {};
  for (const event of OBSERVED_EVENTS) {
    const groups = hooks[event];
    if (groups !== undefined && !Array.isArray(groups)) throw new Error(`settings hooks.${event} is not a list; fix it by hand first`);
    const list: unknown[] = Array.isArray(groups) ? groups : [];
    const command = quoted(paths.observe);
    const existing = list.flatMap((g) => ourHandlers(g, "observe")) as Json[];
    if (existing.length > 0) {
      const stale = existing.filter((h) => h["command"] !== command);
      for (const h of stale) h["command"] = command;
      if (stale.length > 0) changes.push(`update ${event} observer hook path`);
      continue;
    }
    const handler = { type: "command", command, async: true, timeout: 5 };
    list.push(MATCHER_EVENTS.has(event) ? { matcher: "*", hooks: [handler] } : { hooks: [handler] });
    hooks[event] = list;
    changes.push(`add ${event} observer hook`);
  }
  if (paths.lock !== undefined) {
    installSync(hooks, "PreToolUse", "lock", quoted(paths.lock), 5, LOCK_MATCHER, changes);
    installSync(hooks, "SessionEnd", "lock", quoted(paths.lock), 1, undefined, changes);
  }
  if (paths.decide !== undefined) installSync(hooks, "PermissionRequest", "decide", quoted(paths.decide), DECIDE_TIMEOUT_S, "*", changes);
  if (changes.length > 0) next["hooks"] = hooks;

  const ours = quoted(paths.statusline);
  const current = next["statusLine"];
  if (current !== undefined && !isObject(current)) throw new Error('settings "statusLine" is not an object; fix it by hand first');
  if (current === undefined) {
    next["statusLine"] = { type: "command", command: ours };
    changes.push("set the ZenArch status line wrapper");
  } else if (scriptOf(current["command"]) === "statusline") {
    if (current["command"] !== ours) {
      next["statusLine"] = { ...current, command: ours };
      changes.push("update the ZenArch status line wrapper path");
    }
  } else if (typeof current["command"] !== "string") {
    throw new Error('your statusLine has no "command" string, so it cannot be wrapped; fix it by hand first');
  } else {
    if (next["env"] !== undefined && !isObject(next["env"])) throw new Error('settings "env" is not an object; fix it by hand first');
    const env: Json = isObject(next["env"]) ? next["env"] : {};
    // Never adopt an existing value: it can only come from an old partial install or from the user.
    if (env[SAVED_KEY] !== undefined) {
      throw new Error(`env.${SAVED_KEY} already exists and your status line is not ours; remove or merge it by hand first`);
    }
    env[SAVED_KEY] = current["command"];
    next["env"] = env;
    next["statusLine"] = { ...current, command: ours };
    changes.push(`move your status line command to env.${SAVED_KEY}`, "set the ZenArch status line wrapper");
  }
  addReplyRule(next, changes);
  return { next, changes };
}

function addReplyRule(next: Json, changes: string[]): void {
  const perms = next["permissions"];
  if (perms !== undefined && !isObject(perms)) throw new Error('settings "permissions" is not an object; fix it by hand first');
  const p: Json = isObject(perms) ? perms : {};
  const allow = p["allow"];
  if (allow !== undefined && !Array.isArray(allow)) throw new Error("settings permissions.allow is not a list; fix it by hand first");
  const list: unknown[] = Array.isArray(allow) ? allow : [];
  const missing = REPLY_RULES.filter((r) => !list.includes(r));
  if (missing.length === 0) return;
  list.push(...missing);
  p["allow"] = list;
  next["permissions"] = p;
  changes.push(`allow the cockpit chat reply tool (${missing.join(", ")}) without a prompt`);
}

function removeReplyRule(next: Json, changes: string[]): void {
  const perms = next["permissions"];
  if (!isObject(perms) || !Array.isArray(perms["allow"])) return;
  const found = REPLY_RULES.filter((r) => (perms["allow"] as unknown[]).includes(r));
  if (found.length === 0) return;
  const rest = perms["allow"].filter((r) => !REPLY_RULES.includes(r as string));
  if (rest.length > 0) perms["allow"] = rest;
  else delete perms["allow"];
  if (Object.keys(perms).length === 0) delete next["permissions"];
  changes.push(`remove the allow rule ${found.join(", ")}`);
}

/** Build the settings without our hooks and status line, giving the user's status line back. */
export function planRemove(settings: Json): { next: Json; changes: string[] } {
  const next = structuredClone(settings);
  const changes: string[] = [];

  const hooks = next["hooks"];
  if (isObject(hooks)) {
    for (const event of Object.keys(hooks)) {
      const groups = hooks[event];
      if (!Array.isArray(groups)) continue;
      const kept: unknown[] = [];
      for (const group of groups) {
        const handlers = isObject(group) ? group["hooks"] : undefined;
        if (!isObject(group) || !Array.isArray(handlers) || ourHandlers(group).length === 0) {
          kept.push(group);
          continue;
        }
        const scripts = new Set((ourHandlers(group) as Json[]).map((h) => scriptOf(h["command"])!));
        for (const script of scripts) changes.push(`remove ${event} ${LABEL[script]} hook`);
        const rest = handlers.filter((h) => !(isObject(h) && isOurs(h["command"])));
        if (rest.length > 0) kept.push({ ...group, hooks: rest });
      }
      if (kept.length > 0) hooks[event] = kept;
      else delete hooks[event];
    }
    if (Object.keys(hooks).length === 0) delete next["hooks"];
  }

  const line = next["statusLine"];
  if (isObject(line) && isOurs(line["command"])) {
    const env = isObject(next["env"]) ? next["env"] : undefined;
    const saved = env?.[SAVED_KEY];
    if (env && typeof saved === "string") {
      next["statusLine"] = { ...line, command: saved };
      delete env[SAVED_KEY];
      if (Object.keys(env).length === 0) delete next["env"];
      changes.push(`restore your status line command from env.${SAVED_KEY}`);
    } else {
      delete next["statusLine"];
      changes.push("remove the ZenArch status line wrapper");
    }
  }
  removeReplyRule(next, changes);
  return { next, changes };
}

/** Parse a settings file. Missing file gives {}; unreadable JSON throws so we never overwrite it. */
export function readSettings(file: string): Json {
  if (!existsSync(file)) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`cannot parse ${file} as JSON, so it was left alone: ${(error as Error).message}`);
  }
  if (!isObject(parsed)) throw new Error(`${file} is not a JSON object, so it was left alone`);
  return parsed;
}

/** Back up the old file (if any) as <file>.zenarch-backup-<UTC stamp>, then write atomically. Returns the backup path or "". */
export function writeSettings(file: string, next: Json, now: Date = new Date()): string {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  let backup = "";
  if (existsSync(file)) {
    const stamp = now.toISOString().replace(/\.\d+Z$/, "").replace(/[-:]/g, "").replace("T", "-");
    const ms = String(now.getUTCMilliseconds()).padStart(3, "0");
    backup = `${file}.zenarch-backup-${stamp}-${ms}-${randomBytes(3).toString("hex")}`;
    copyFileSync(file, backup, constants.COPYFILE_EXCL);
  }
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  replaceFile(tmp, file);
  return backup;
}
