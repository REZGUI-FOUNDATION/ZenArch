// Launching a new chat-ready Claude Code session (#162). Pure helpers and the small launch.json store:
// the folders the board picked before, the terminal command per platform, and the exact command line.
// The browser never sends a path; the folder always comes from launch.json. Nothing here runs a shell.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { resolveInside } from "./paths.ts";

export const MAX_FOLDERS = 8;
/** The interactive command, the same as docs/chat.md. Never `-p`; permissions only through the allow-listed --permission-mode. */
export const CLAUDE_ARGS = "--dangerously-load-development-channels server:zenarch";
/** The channel from the installed plugin (P1-071) with `--channels`. During the research preview it takes only plugins on
 * Anthropic's allowlist, or the ones the managed settings allow [TO VERIFY for a personal Max account]; for any other
 * the channel does not register (https://code.claude.com/docs/en/channels, "Research preview", read 18/12/2026).
 * So it is used only when the managed allow-list names the plugin. */
export const PLUGIN_ARGS = "--channels plugin:zenarch@zenarch-local";
/** The same plugin with the development flag: the person accepts a warning in the terminal. */
export const PLUGIN_DEV_ARGS = "--dangerously-load-development-channels plugin:zenarch@zenarch-local";

/** How a launch loads the channel: `plugin` (`--channels`), `dev-plugin` (the development flag on the plugin) or `server`.
 * A boolean is the old form: true is `plugin`. */
export type ChannelKind = "server" | "plugin" | "dev-plugin";
export function channelArgs(plugin: boolean | ChannelKind = false): string {
  const k: ChannelKind = plugin === true ? "plugin" : plugin === false ? "server" : plugin;
  return k === "plugin" ? PLUGIN_ARGS : k === "dev-plugin" ? PLUGIN_DEV_ARGS : CLAUDE_ARGS;
}

/** Model aliases and effort levels a new session may start with (`claude --help`, Claude Code 2.1.346). Allow-lists:
 * only these words ever reach a command line. */
export const CLAUDE_MODELS = ["fable", "opus", "sonnet", "haiku"] as const;
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
/** Permission modes a new session may start in (P1-046; `claude --help` lists them). bypassPermissions is godmode,
 * allowed by the board amendment of 14/12/2026 to rule 4 (picked by the board after a warning, audited). Never dontAsk
 * (it silently refuses what the board would want to see). */
export const MODES = ["manual", "acceptEdits", "plan", "auto", "bypassPermissions"] as const;
export interface ClaudeChoice {
  model?: (typeof CLAUDE_MODELS)[number]; effort?: (typeof EFFORTS)[number]; mode?: (typeof MODES)[number];
  /** A session id ZenArch picks for a hand-off (P3-033), as `--session-id <uuid>` (https://code.claude.com/docs/en/cli-reference, read 15/12/2026). */
  session?: string;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A model or effort from untrusted input, or undefined when absent; throws on any other value. */
export function parseChoice(model: unknown, effort: unknown, mode?: unknown): ClaudeChoice {
  const out: ClaudeChoice = {};
  if (model !== undefined && model !== "") {
    if (!(CLAUDE_MODELS as readonly unknown[]).includes(model)) throw new Error(`model is one of ${CLAUDE_MODELS.join(", ")}`);
    out.model = model as (typeof CLAUDE_MODELS)[number];
  }
  if (effort !== undefined && effort !== "") {
    if (!(EFFORTS as readonly unknown[]).includes(effort)) throw new Error(`effort is one of ${EFFORTS.join(", ")}`);
    out.effort = effort as (typeof EFFORTS)[number];
  }
  if (mode !== undefined && mode !== "") {
    if (!(MODES as readonly unknown[]).includes(mode)) throw new Error(`mode is one of ${MODES.join(", ")}`);
    out.mode = mode as (typeof MODES)[number];
  }
  return out;
}

/** The extra flags for a choice, with a leading space, or "". */
export function choiceFlags(c: ClaudeChoice = {}): string {
  const session = c.session !== undefined && UUID.test(c.session) ? ` --session-id ${c.session}` : "";
  return `${c.model === undefined ? "" : ` --model ${c.model}`}${c.effort === undefined ? "" : ` --effort ${c.effort}`}${c.mode === undefined ? "" : ` --permission-mode ${c.mode}`}${session}`;
}

/** The environment for a `claude` that ZenArch starts: the caller's, without the variables of the Claude Code (or the
 * desktop app) that started ZenArch, so the new session does not believe it is a child of that one. Keeps PATH, HOME,
 * APPDATA and ZENARCH_CHAT. Pure. */
export function cleanClaudeEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([k]) => { const u = k.toUpperCase(); return u !== "CLAUDECODE" && !u.startsWith("CLAUDE_CODE_"); }));
}

export interface LaunchPlan {
  cmd: string;
  args: string[];
  cwd: string;
  /** ZENARCH_HOME for the new session. */
  home?: string;
}

export interface PlanInput {
  /** wt.exe was found on PATH (Windows). */
  wt: boolean;
  folder: string;
  /** The script to run (macOS and Linux). */
  script?: string;
  /** The cockpit's ZenArch home, passed as ZENARCH_HOME so the new session's channel writes where the cockpit reads. */
  home?: string;
  /** The Linux terminal program; default x-terminal-emulator. */
  terminal?: string;
  /** Model, effort and permission mode for the new session. */
  choice?: ClaudeChoice;
  /** How the channel is loaded (P1-071); true means `plugin`. */
  plugin?: boolean | ChannelKind;
  /** The first message of the new session (P2-062), as `claude "query"` (https://code.claude.com/docs/en/cli-reference, read 15/12/2026). */
  prompt?: string;
  /** Windows: start the window minimized (the `--channels` path asks nothing, so nobody needs to see it). */
  minimized?: boolean;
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

/** A PowerShell single-quoted word: ' becomes ''. */
export function psQuote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** The PowerShell line for a launch: the home (when given) as ZENARCH_HOME, then the command. */
export function windowsLine(home?: string, choice?: ClaudeChoice, plugin: boolean | ChannelKind = false, prompt?: string): string {
  const cmd = `$env:ZENARCH_CHAT='1'; claude ${firstMessage(prompt, psQuote)}${channelArgs(plugin)}${choiceFlags(choice)}`;
  return home === undefined ? cmd : `$env:ZENARCH_HOME=${psQuote(home)}; ${cmd}`;
}

/** The first message, quoted, with a trailing space, or "". It comes right after `claude`, before the channel flag
 * that takes a value. One line only: a newline is turned into a space. */
export function firstMessage(prompt: string | undefined, quote: (v: string) => string): string {
  return prompt === undefined || prompt.trim() === "" ? "" : `${quote(prompt.replace(/[\r\n]+/g, " "))} `;
}

/** The sh script macOS and Linux terminals run. */
export function scriptText(folder: string, home?: string, choice?: ClaudeChoice, plugin: boolean | ChannelKind = false, prompt?: string): string {
  const env = home === undefined ? "" : `ZENARCH_HOME=${shQuote(home)} `;
  return `#!/bin/sh\ncd ${shQuote(folder)} || exit 1\n${env}ZENARCH_CHAT=1 exec claude ${firstMessage(prompt, shQuote)}${channelArgs(plugin)}${choiceFlags(choice)}\n`;
}

/** What to spawn for a launch. The folder is the cwd (and wt's -d), never part of a command string. */
export function launchPlan(platform: NodeJS.Platform, input: PlanInput): LaunchPlan {
  const { folder } = input;
  if (platform === "win32") {
    const enc = encodeCommand(windowsLine(input.home, input.choice, input.plugin ?? false, input.prompt));
    if (input.minimized === true) return { cmd: "cmd.exe", args: ["/d", "/c", "start", "", "/min", "powershell.exe", "-NoExit", "-EncodedCommand", enc], cwd: folder, ...(input.home === undefined ? {} : { home: input.home }) };
    if (input.wt) return { cmd: "wt.exe", args: ["-w", "new", "-d", folder, "powershell.exe", "-NoExit", "-EncodedCommand", enc], cwd: folder, ...(input.home === undefined ? {} : { home: input.home }) };
    return { cmd: "cmd.exe", args: ["/d", "/c", "start", "", "powershell.exe", "-NoExit", "-EncodedCommand", enc], cwd: folder, ...(input.home === undefined ? {} : { home: input.home }) };
  }
  const script = input.script ?? "";
  if (platform === "darwin") return { cmd: "open", args: ["-a", "Terminal", script], cwd: folder, ...(input.home === undefined ? {} : { home: input.home }) };
  return { cmd: input.terminal ?? "x-terminal-emulator", args: ["-e", "sh", script], cwd: folder, ...(input.home === undefined ? {} : { home: input.home }) };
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
        // silent: not here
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
export function writeScript(home: string, folder: string, passHome = false, choice?: ClaudeChoice, plugin: boolean | ChannelKind = false, prompt?: string): string {
  const file = resolveInside(home, "launch/zenarch-chat.command");
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, scriptText(folder, passHome ? home : undefined, choice, plugin, prompt), { mode: 0o700 });
  return file;
}

export function folderExists(folder: string): boolean {
  return existsSync(folder) && isDir(folder);
}
