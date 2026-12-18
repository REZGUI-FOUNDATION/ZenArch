// Keep the ZenArch channel plugin in step with the ZenArch that runs now (board trial 18/12/2026: the installed plugin
// still started the repository source after the npm package was installed, so the chat session got no message).
// Pure helpers plus one small writer. The files are the local marketplace in <home>/claude-marketplace and the copy
// Claude Code keeps of the plugin (`installPath` in ~/.claude/plugins/installed_plugins.json). Nothing here runs claude.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MARKETPLACE, PLUGIN, PLUGIN_ID, pluginChannelProblems } from "../adapters/claude-code/channel-plugin.ts";
import { cliBin } from "./autostart.ts";
import { pluginSkill, SKILL_PATH } from "./plugin-skill.ts";

/** How a new chat loads the channel. `plugin`: `--channels` (only when the managed allow-list names the plugin and the
 * installed files are current); `dev-plugin`: the development flag on the plugin; `server`: the hand-registered server. */
export type ChannelMode = "server" | "plugin" | "dev-plugin";

/** The `.mcp.json` of the plugin: the server command is the entry of the code that runs now. Pure. */
export function pluginMcpText(node: string, bin: string, home: string): string {
  return `${JSON.stringify({ mcpServers: { [PLUGIN]: { command: node, args: [bin, "mcp", "--home", home] } } }, null, 2)}\n`;
}

/** The marketplace folder's files, relative path to content. Pure. */
export function marketplaceFiles(node: string, bin: string, home: string, ver: string): Record<string, string> {
  const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;
  return {
    ".claude-plugin/marketplace.json": json({ name: MARKETPLACE, description: "ZenArch, local only", owner: { name: "ZenArch" }, plugins: [{ name: PLUGIN, source: `./plugins/${PLUGIN}`, description: "ZenArch cockpit chat channel" }] }),
    [`plugins/${PLUGIN}/.claude-plugin/plugin.json`]: json({ name: PLUGIN, version: ver, description: "ZenArch cockpit chat channel" }),
    [`plugins/${PLUGIN}/.mcp.json`]: pluginMcpText(node, bin, home),
    // P6-137: the skill of an interactive session (layout: https://code.claude.com/docs/en/plugins/components.md, "Skills").
    [`plugins/${PLUGIN}/${SKILL_PATH}`]: pluginSkill(),
  };
}

export interface SyncInput {
  home: string;
  userHome: string;
  node: string;
  bin: string;
  version: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    // silent: a missing file reads as different
    return undefined;
  }
}

/** The folder Claude Code keeps the installed plugin in, or undefined when it is not installed or unreadable. */
export function installedPath(userHome: string): string | undefined {
  const text = readText(path.join(userHome, ".claude", "plugins", "installed_plugins.json"));
  if (text === undefined) return undefined;
  let plugins: unknown;
  try {
    plugins = (JSON.parse(text) as { plugins?: unknown }).plugins;
  } catch {
    // silent: a damaged list reads as not installed
    return undefined;
  }
  const entry = isObject(plugins) ? plugins[PLUGIN_ID] : undefined;
  const first: unknown = Array.isArray(entry) ? entry[0] : entry;
  const p = isObject(first) ? first["installPath"] : undefined;
  return typeof p === "string" && path.isAbsolute(p) ? p : undefined;
}

/** The files that differ from what this ZenArch would write: relative names in the marketplace, and in the installed
 * copy `installed:<name>`. The installed copy is checked only where it exists. Read only. */
export function pluginDiff(i: SyncInput): string[] {
  const files = marketplaceFiles(i.node, i.bin, i.home, i.version);
  const market = path.join(i.home, "claude-marketplace");
  const out = Object.keys(files).filter((rel) => readText(path.join(market, rel)) !== files[rel]);
  const inst = installedPath(i.userHome);
  if (inst !== undefined) {
    const base = `plugins/${PLUGIN}/`;
    for (const rel of Object.keys(files)) if (rel.startsWith(base) && readText(path.join(inst, rel.slice(base.length))) !== files[rel]) out.push(`installed:${rel.slice(base.length)}`);
  } else out.push("installed:missing");
  return out;
}

/** Write what differs, in the marketplace and in the installed copy (never creating the installed folder: a plugin that
 * is not installed stays for `zenarch channel --yes`). Returns the names written. */
export function syncPluginFiles(i: SyncInput): string[] {
  const files = marketplaceFiles(i.node, i.bin, i.home, i.version);
  const market = path.join(i.home, "claude-marketplace");
  const done: string[] = [];
  const put = (root: string, rel: string, content: string, label: string): void => {
    const file = path.join(root, rel);
    if (readText(file) === content) return;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    done.push(label);
  };
  for (const [rel, content] of Object.entries(files)) put(market, rel, content, rel);
  const inst = installedPath(i.userHome);
  if (inst !== undefined && existsSync(inst)) {
    const base = `plugins/${PLUGIN}/`;
    for (const [rel, content] of Object.entries(files)) if (rel.startsWith(base)) put(inst, rel.slice(base.length), content, `installed:${rel.slice(base.length)}`);
  }
  return done;
}

/** How a launch loads the channel (see ChannelMode). `diff` is the result of pluginDiff after a sync. */
export function channelMode(platform: NodeJS.Platform, folder: string, userHome: string, diff: string[], read?: (f: string) => string | undefined): ChannelMode {
  const base = { platform, userHome, folder, ...(read === undefined ? {} : { read }) };
  if (pluginChannelProblems(base).length > 0) return "server";
  return pluginChannelProblems({ ...base, managed: true }).length === 0 && diff.length === 0 ? "plugin" : "dev-plugin";
}

/** What a launch finds: the mode and the files written to bring the plugin in step with this ZenArch. */
export interface Prepared {
  mode: ChannelMode;
  written: string[];
}

/** Sync the plugin files with the code that runs now, then say how to load the channel. A failed write leaves the
 * diff and the launch uses the development flag. `input` is injectable for tests. */
export function prepareChannel(platform: NodeJS.Platform, folder: string, input: SyncInput): Prepared {
  let written: string[] = [];
  try {
    written = syncPluginFiles(input);
  } catch {
    // silent: the diff below still shows the files as different, so the launch falls back to the development flag
  }
  return { mode: channelMode(platform, folder, input.userHome, pluginDiff(input)), written };
}

/** The real input: this process's node and CLI entry, the user's home and the version in package.json. */
export function realSyncInput(home: string): SyncInput {
  const file = new URL("../../package.json", import.meta.url);
  return { home, userHome: os.homedir(), node: process.execPath, bin: cliBin(), version: (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version };
}
