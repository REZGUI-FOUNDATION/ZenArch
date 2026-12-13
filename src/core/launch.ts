// Launching a new chat-ready Claude Code session (#162). Pure helpers and the small launch.json store:
// the folders the board picked before, the terminal command per platform, and the exact command line.
// The browser never sends a path; the folder always comes from launch.json. Nothing here runs a shell.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { resolveInside } from "./paths.ts";

export const MAX_FOLDERS = 8;
/** The interactive command, the same as docs/chat.md. Never `-p`, never skip-permissions. */
export const CLAUDE_ARGS = "--dangerously-load-development-channels server:zenarch";

export interface LaunchPlan {
  cmd: string;
  args: string[];
  cwd: string;
}

export interface PlanInput {
  /** wt.exe was found on PATH (Windows). */
  wt: boolean;
  folder: string;
  /** The script to run (macOS and Linux). */
  script?: string;
  /** The Linux terminal program; default x-terminal-emulator. */
  terminal?: string;
}

/** The PowerShell line a Windows terminal runs. */
export const WINDOWS_COMMAND = `$env:ZENARCH_CHAT='1'; claude ${CLAUDE_ARGS}`;
export const POSIX_COMMAND = `ZENARCH_CHAT=1 claude ${CLAUDE_ARGS}`;

/** The copyable line for this platform. */
export function commandFor(platform: NodeJS.Platform): string {
  return platform === "win32" ? WINDOWS_COMMAND : POSIX_COMMAND;
}

/** -EncodedCommand takes base64 of UTF-16LE text; it also keeps `;` away from wt's own separator. */
export function encodeCommand(text: string): string {
  return Buffer.from(text, "utf16le").toString("base64");
}

/** A POSIX single-quoted word: ' becomes '\''. */
export function shQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/** The sh script macOS and Linux terminals run. */
export function scriptText(folder: string): string {
  return `#!/bin/sh\ncd ${shQuote(folder)} || exit 1\nZENARCH_CHAT=1 exec claude ${CLAUDE_ARGS}\n`;
}

/** What to spawn for a launch. The folder is the cwd (and wt's -d), never part of a command string. */
export function launchPlan(platform: NodeJS.Platform, input: PlanInput): LaunchPlan {
  const { folder } = input;
  if (platform === "win32") {
    const enc = encodeCommand(WINDOWS_COMMAND);
    if (input.wt) return { cmd: "wt.exe", args: ["-w", "new", "-d", folder, "powershell.exe", "-NoExit", "-EncodedCommand", enc], cwd: folder };
    return { cmd: "cmd.exe", args: ["/d", "/c", "start", "", "powershell.exe", "-NoExit", "-EncodedCommand", enc], cwd: folder };
  }
  const script = input.script ?? "";
  if (platform === "darwin") return { cmd: "open", args: ["-a", "Terminal", script], cwd: folder };
  return { cmd: input.terminal ?? "x-terminal-emulator", args: ["-e", "sh", script], cwd: folder };
}

export const LINUX_TERMINALS = ["x-terminal-emulator", "gnome-terminal", "konsole", "xterm"] as const;

/** The first executable called `name` on PATH (no shell); on Windows tries .exe, .cmd and .bat too. */
export function onPath(name: string, platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): boolean {
  const dirs = (env["PATH"] ?? env["Path"] ?? "").split(platform === "win32" ? ";" : ":").filter((d) => d !== "");
  const names = platform === "win32" && !/\.[a-z]+$/i.test(name) ? [`${name}.exe`, `${name}.cmd`, `${name}.bat`] : [name];
  for (const d of dirs) {
    for (const n of names) {
      try {
        if (statSync(path.join(d, n)).isFile()) return true;
      } catch {
        // not here
      }
    }
  }
  return false;
}

/** What a launch would open on this machine, or null when nothing is found. */
export function detectTerminal(platform: NodeJS.Platform = process.platform, has: (name: string) => boolean = (n) => onPath(n, platform)): string | null {
  if (platform === "win32") return has("wt") ? "wt" : has("powershell") ? "powershell" : null;
  if (platform === "darwin") return "terminal";
  return LINUX_TERMINALS.find((t) => has(t)) ?? null;
}

function storePath(home: string): string {
  return resolveInside(home, "launch.json");
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** The saved folders, most recent first, at most 8, only absolute paths that are still directories. */
export function readFolders(home: string): string[] {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(storePath(home), "utf8"));
  } catch {
    return [];
  }
  const list = typeof raw === "object" && raw !== null ? (raw as { folders?: unknown }).folders : undefined;
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const f of list) {
    if (typeof f === "string" && path.isAbsolute(f) && !out.includes(f) && isDir(f)) out.push(f);
    if (out.length === MAX_FOLDERS) break;
  }
  return out;
}

/** Move `folder` to the front of launch.json (added when new) and return the list. */
export function saveFolder(home: string, folder: string): string[] {
  const folders = [folder, ...readFolders(home).filter((f) => f !== folder)].slice(0, MAX_FOLDERS);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(storePath(home), JSON.stringify({ folders }), { mode: 0o600 });
  return folders;
}

/** Write the launch script (macOS and Linux) to <home>/launch/zenarch-chat.command, mode 0700. */
export function writeScript(home: string, folder: string): string {
  const file = resolveInside(home, "launch/zenarch-chat.command");
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, scriptText(folder), { mode: 0o700 });
  return file;
}

export function folderExists(folder: string): boolean {
  return existsSync(folder) && isDir(folder);
}
