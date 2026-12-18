// Is the ZenArch channel plugin ready (P1-071)? When it is, a new chat starts with
// `--dangerously-load-development-channels plugin:zenarch@zenarch-local`. The plain `--channels` flag takes only plugins on
// Anthropic's allowlist during the research preview; for any other plugin Claude Code starts but the channel does not
// register (https://code.claude.com/docs/en/channels, "Research preview", read 18/12/2026). The development flag shows a
// warning the user accepts in the terminal, so the terminal is never minimized. Otherwise the launch uses `server:zenarch`.
// Read only: this file never writes Claude Code's config.
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const MARKETPLACE = "zenarch-local";
export const PLUGIN = "zenarch";
export const PLUGIN_ID = `${PLUGIN}@${MARKETPLACE}`;

/** Where Claude Code reads the managed settings file (https://code.claude.com/docs/en/settings, read 14/12/2026)
 *  [TO VERIFY: drop-in folders and the Windows registry policy are not read here; then the launch keeps the old flag]. */
export function managedSettingsPath(platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32") return "C:\\Program Files\\ClaudeCode\\managed-settings.json";
  if (platform === "darwin") return "/Library/Application Support/ClaudeCode/managed-settings.json";
  return "/etc/claude-code/managed-settings.json";
}

export interface ReadyInput {
  platform?: NodeJS.Platform;
  /** The user's home (default os.homedir()). */
  userHome?: string;
  /** The folder the session starts in: a project-level `zenarch` server there also shadows the plugin. */
  folder?: string;
  /** Also require the managed settings allow-list (only for `--channels`, which a launch no longer uses). */
  managed?: boolean;
  /** File reader, injectable for tests; returns undefined when the file is missing or unreadable. */
  read?: (file: string) => string | undefined;
}

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function readFile(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    // silent: a missing or unreadable file reads as nothing, as for any optional file
    return undefined;
  }
}

function parse(text: string | undefined): Json | undefined {
  if (text === undefined) return undefined;
  try {
    const v: unknown = JSON.parse(text);
    return isObject(v) ? v : undefined;
  } catch {
    // silent: text that is not a JSON object reads as nothing; the caller treats it as not set
    return undefined;
  }
}

/** The reasons the plugin channel cannot be used; empty when it is ready. */
export function pluginChannelProblems(input: ReadyInput = {}): string[] {
  const platform = input.platform ?? process.platform;
  const home = input.userHome ?? os.homedir();
  const read = input.read ?? readFile;
  const problems: string[] = [];

  const installed = parse(read(path.join(home, ".claude", "plugins", "installed_plugins.json")));
  const plugins = installed?.["plugins"];
  if (!isObject(plugins) || plugins[PLUGIN_ID] === undefined) problems.push("plugin not installed");

  const enabled = parse(read(path.join(home, ".claude", "settings.json")))?.["enabledPlugins"];
  if (isObject(enabled) && enabled[PLUGIN_ID] === false) problems.push("plugin disabled");

  if (input.managed === true) {
    const managed = parse(read(managedSettingsPath(platform)));
    const allowed = managed?.["allowedChannelPlugins"];
    const listed = Array.isArray(allowed) && allowed.some((e) => isObject(e) && e["marketplace"] === MARKETPLACE && e["plugin"] === PLUGIN);
    if (managed?.["channelsEnabled"] !== true || !listed) problems.push("channel not allowed by managed settings");
  }

  // Claude Code suppresses a plugin server that duplicates a hand-registered one (debug log 14/12/2026).
  const user = parse(read(path.join(home, ".claude.json")));
  const servers = user?.["mcpServers"];
  if (isObject(servers) && servers[PLUGIN] !== undefined) problems.push("a hand-registered zenarch server shadows the plugin");
  const projects = user?.["projects"];
  if (input.folder !== undefined && isObject(projects)) {
    const want = path.resolve(input.folder).replaceAll("\\", "/").toLowerCase();
    for (const [key, value] of Object.entries(projects)) {
      if (path.resolve(key).replaceAll("\\", "/").toLowerCase() !== want || !isObject(value)) continue;
      const own = value["mcpServers"];
      if (isObject(own) && own[PLUGIN] !== undefined) problems.push("a project zenarch server shadows the plugin");
    }
  }
  return problems;
}

export function pluginChannelReady(input: ReadyInput = {}): boolean {
  return pluginChannelProblems(input).length === 0;
}
