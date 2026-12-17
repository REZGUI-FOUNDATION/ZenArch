// Read-only discovery of interactive agent session tools on this computer, and of Claude Code's folders.
// It never runs a tool and never reads a file except settings.json, which is parsed only to see which keys exist.
// Facts relied on (docs read 13/12/2026):
//   https://code.claude.com/docs/en/setup : the native launcher is ~/.local/bin/claude
//     (Windows: %USERPROFILE%\.local\bin\claude.exe); npm install is "npm install -g @anthropic-ai/claude-code".
//   https://code.claude.com/docs/en/env-vars : CLAUDE_CONFIG_DIR overrides the config directory (default ~/.claude).
//   https://code.claude.com/docs/en/settings : on Windows ~/.claude is %USERPROFILE%\.claude; user settings file settings.json.
//   https://code.claude.com/docs/en/sessions : transcripts are under <config dir>/projects/.
// Every file system call is wrapped: an error means "not found", never a throw.

import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** The environment the functions look at. Pass a fake one in tests. */
export interface Env {
  env: Record<string, string | undefined>;
  home: string;
  platform: NodeJS.Platform;
}

export function defaultEnv(): Env {
  return { env: process.env, home: homedir(), platform: process.platform };
}

/** CLAUDE_CONFIG_DIR when set and absolute, else <home>/.claude. */
export function claudeConfigDir(e: Env): string {
  const set = lookup(e, "CLAUDE_CONFIG_DIR")?.trim();
  const abs = e.platform === "win32" ? path.win32.isAbsolute(set ?? "") : path.posix.isAbsolute(set ?? "");
  if (set && abs) return set;
  return path.join(e.home, ".claude");
}

export function claudeProjectsDir(e: Env): string {
  return path.join(claudeConfigDir(e), "projects");
}

export interface ToolSpec {
  name: string;
  role: "interactive-agent-session";
  commands: string[];
}

export const KNOWN_TOOLS: readonly ToolSpec[] = [
  { name: "Claude Code", role: "interactive-agent-session", commands: ["claude"] },
  // The next three command names come from each tool's README, [TO VERIFY] per release.
  { name: "Codex CLI", role: "interactive-agent-session", commands: ["codex"] },
  { name: "Gemini CLI", role: "interactive-agent-session", commands: ["gemini"] },
  { name: "OpenCode", role: "interactive-agent-session", commands: ["opencode"] },
];

export interface FoundTool {
  name: string;
  found: boolean;
  path?: string;
}

/** Find a command in PATH, then in extraDirs. Returns the first absolute path, or undefined. */
export function findOnPath(command: string, e: Env, extraDirs: string[] = []): string | undefined {
  const win = e.platform === "win32";
  const pathValue = lookup(e, "PATH") ?? "";
  const dirs = [...pathValue.split(win ? ";" : ":"), ...extraDirs].map((d) => d.trim()).filter((d) => d !== "");
  const names = win ? windowsNames(command, e) : [command];
  for (const dir of dirs) {
    // A relative PATH entry depends on the current folder: skip it rather than run a planted file.
    if (!(win ? path.win32.isAbsolute(dir) : path.posix.isAbsolute(dir))) continue;
    const base = path.resolve(dir);
    for (const name of names) {
      const candidate = path.join(base, name);
      if (isRunnable(candidate, win)) return candidate;
    }
  }
  return undefined;
}

/** Look for every known tool. The first command found wins. */
export function discoverTools(e: Env = defaultEnv()): FoundTool[] {
  return KNOWN_TOOLS.map((tool) => {
    const extra = tool.name === "Claude Code" ? [path.join(e.home, ".local", "bin")] : [];
    for (const command of tool.commands) {
      const found = findOnPath(command, e, extra);
      if (found) return { name: tool.name, found: true, path: found };
    }
    return { name: tool.name, found: false };
  });
}

export interface ClaudeCodeInfo {
  configDir: string;
  configDirExists: boolean;
  projectsDir: string;
  projectsDirExists: boolean;
  settingsFile: string;
  settingsExists: boolean;
  /** undefined when the file is missing or is not a JSON object. */
  settingsKeys: { hooks: boolean; statusLine: boolean } | undefined;
}

export function inspectClaudeCode(e: Env = defaultEnv()): ClaudeCodeInfo {
  const configDir = claudeConfigDir(e);
  const projectsDir = claudeProjectsDir(e);
  const settingsFile = path.join(configDir, "settings.json");
  let settingsKeys: ClaudeCodeInfo["settingsKeys"];
  try {
    const parsed: unknown = JSON.parse(readFileSync(settingsFile, "utf8"));
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      settingsKeys = { hooks: "hooks" in parsed, statusLine: "statusLine" in parsed };
    }
  } catch {
    // silent: an unreadable settings file leaves the keys unknown (undefined), which the report shows as unknown
    settingsKeys = undefined;
  }
  return {
    configDir,
    configDirExists: isDir(configDir),
    projectsDir,
    projectsDirExists: isDir(projectsDir),
    settingsFile,
    settingsExists: isFile(settingsFile),
    settingsKeys,
  };
}

// Environment keys are case-insensitive on Windows ("Path" versus "PATH").
function lookup(e: Env, key: string): string | undefined {
  if (e.platform !== "win32") return e.env[key];
  const wanted = key.toLowerCase();
  for (const [k, v] of Object.entries(e.env)) if (k.toLowerCase() === wanted) return v;
  return undefined;
}

// On Windows the command is tried with each PATHEXT extension, lowercase and as given.
function windowsNames(command: string, e: Env): string[] {
  const exts = (lookup(e, "PATHEXT") ?? ".COM;.EXE;.BAT;.CMD").split(";").filter((x) => x !== "");
  const names: string[] = [];
  for (const ext of exts) for (const x of [ext.toLowerCase(), ext]) if (!names.includes(command + x)) names.push(command + x);
  return names;
}

function isRunnable(file: string, win: boolean): boolean {
  try {
    const st = statSync(file);
    return st.isFile() && (win || (st.mode & 0o111) !== 0);
  } catch {
    return false;
  }
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}
