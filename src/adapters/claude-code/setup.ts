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
//  - [TO VERIFY] the quoted `"node" "script"` command also works when Claude Code falls back to PowerShell
//    (PowerShell needs `& ` before a quoted program path); the default Git Bash is the tested case.
//  - [TO VERIFY] that ZENARCH_STATUSLINE_CMD in `env` reaches the status line process (docs say `env` applies
//    to every session and its subprocesses, but we have not run it).

import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface SensorPaths {
  node: string;
  observe: string;
  statusline: string;
}

type Json = Record<string, unknown>;

const SENSORS_DIR = fileURLToPath(new URL("../../sensors/", import.meta.url));
const OBSERVE_SUFFIX = "/src/sensors/observe.mjs";
const STATUSLINE_SUFFIX = "/src/sensors/statusline.mjs";
const SAVED_KEY = "ZENARCH_STATUSLINE_CMD";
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
  "SubagentStop",
  "PreCompact",
];

const slash = (p: string): string => p.replace(/\\/g, "/");

/** Absolute paths: this Node binary and the sensor scripts of this checkout. */
export function defaultSensorPaths(): SensorPaths {
  return {
    node: slash(process.execPath),
    observe: slash(path.join(SENSORS_DIR, "observe.mjs")),
    statusline: slash(path.join(SENSORS_DIR, "statusline.mjs")),
  };
}

/** True when a command string runs one of our two sensor scripts. */
export function isOurs(command: unknown): boolean {
  if (typeof command !== "string") return false;
  const c = slash(command);
  return c.includes(`${OBSERVE_SUFFIX}"`) || c.includes(`${STATUSLINE_SUFFIX}"`) || c.endsWith(OBSERVE_SUFFIX) || c.endsWith(STATUSLINE_SUFFIX);
}

const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);
const quoted = (node: string, script: string): string => `"${slash(node)}" "${slash(script)}"`;

/** Our handlers inside one matcher group. */
function ourHandlers(group: unknown): unknown[] {
  const list = isObject(group) ? group["hooks"] : undefined;
  return Array.isArray(list) ? list.filter((h) => isObject(h) && isOurs(h["command"])) : [];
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
    if (list.some((g) => ourHandlers(g).length > 0)) continue;
    const handler = { type: "command", command: quoted(paths.node, paths.observe), async: true, timeout: 5 };
    list.push(MATCHER_EVENTS.has(event) ? { matcher: "*", hooks: [handler] } : { hooks: [handler] });
    hooks[event] = list;
    changes.push(`add ${event} observer hook`);
  }
  if (changes.length > 0) next["hooks"] = hooks;

  const ours = quoted(paths.node, paths.statusline);
  const current = next["statusLine"];
  if (current !== undefined && !isObject(current)) throw new Error('settings "statusLine" is not an object; fix it by hand first');
  if (current === undefined) {
    next["statusLine"] = { type: "command", command: ours };
    changes.push("set the ZenArch status line wrapper");
  } else if (isOurs(current["command"])) {
    if (current["command"] !== ours) {
      next["statusLine"] = { ...current, command: ours };
      changes.push("update the ZenArch status line wrapper path");
    }
  } else if (typeof current["command"] !== "string") {
    throw new Error('your statusLine has no "command" string, so it cannot be wrapped; fix it by hand first');
  } else {
    if (next["env"] !== undefined && !isObject(next["env"])) throw new Error('settings "env" is not an object; fix it by hand first');
    const env: Json = isObject(next["env"]) ? next["env"] : {};
    const saved = env[SAVED_KEY];
    if (saved !== undefined && saved !== current["command"]) {
      throw new Error(`env.${SAVED_KEY} already holds a different command; remove or merge it by hand first`);
    }
    env[SAVED_KEY] = current["command"];
    next["env"] = env;
    next["statusLine"] = { ...current, command: ours };
    changes.push(`move your status line command to env.${SAVED_KEY}`, "set the ZenArch status line wrapper");
  }
  return { next, changes };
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
        changes.push(`remove ${event} observer hook`);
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
    backup = `${file}.zenarch-backup-${stamp}`;
    copyFileSync(file, backup);
  }
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
  return backup;
}
