// zenarch channel (P1-072): make a cockpit chat start quietly through the Claude Code channel plugin (P1-071).
// 1. Writes a local marketplace in <home>/claude-marketplace whose plugin `zenarch` runs `zenarch mcp` and holds the
//    skill `skills/zenarch/SKILL.md` for interactive sessions (P6-137).
// 2. Runs `claude plugin marketplace add <dir>` and `claude plugin install zenarch@zenarch-local`
//    (reinstalls when our files changed, so the plugin cache never keeps an old path).
// 3. Removes a hand-registered user `zenarch` MCP server, which shadows the plugin, after a backup of ~/.claude.json.
// 4. Allows the channel in Claude Code's managed settings with one admin prompt (merge, backup first; managed.ts).
// Shows the plan first; changes only with --yes. Runs `claude` only for its plugin and mcp management commands,
// never a session.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { managedSettingsPath, MARKETPLACE, PLUGIN, PLUGIN_ID } from "../adapters/claude-code/channel-plugin.ts";
import { zenarchHome } from "../core/paths.ts";
import { cliBin } from "./autostart.ts";
import { version, type Io } from "./main.ts";
import { pluginSkill, SKILL_PATH } from "./plugin-skill.ts";
import { planManaged, readManaged, runElevated, writeManaged, type ManagedPlan } from "./managed.ts";

const USAGE = "Usage: zenarch channel [--yes]";
type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** The marketplace folder's files, relative path to content. Pure. */
export function marketplaceFiles(node: string, bin: string, home: string, ver: string): Record<string, string> {
  const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;
  return {
    ".claude-plugin/marketplace.json": json({ name: MARKETPLACE, description: "ZenArch, local only", owner: { name: "ZenArch" }, plugins: [{ name: PLUGIN, source: `./plugins/${PLUGIN}`, description: "ZenArch cockpit chat channel" }] }),
    [`plugins/${PLUGIN}/.claude-plugin/plugin.json`]: json({ name: PLUGIN, version: ver, description: "ZenArch cockpit chat channel" }),
    [`plugins/${PLUGIN}/.mcp.json`]: json({ mcpServers: { [PLUGIN]: { command: node, args: [bin, "mcp", "--home", home] } } }),
    // P6-137: the skill of an interactive session (layout: https://code.claude.com/docs/en/plugins/components.md, "Skills").
    [`plugins/${PLUGIN}/${SKILL_PATH}`]: pluginSkill(),
  };
}

export interface ChannelDeps {
  home: string;
  userHome: string;
  node: string;
  bin: string;
  version: string;
  /** Runs `claude <args>`; status is null when claude cannot be started. */
  claude(args: string[]): { status: number | null; output: string };
  now(): Date;
  /** Claude Code's managed settings file and the admin-prompt runner. */
  managed: string;
  elevate(script: string): boolean;
}

function readJson(file: string): Json | undefined {
  try {
    const v: unknown = JSON.parse(readFileSync(file, "utf8"));
    return isObject(v) ? v : undefined;
  } catch {
    // silent: a missing or damaged file reads as absent
    return undefined;
  }
}

export interface ChannelState {
  files: Record<string, string>;
  changed: string[];
  marketplaceKnown: boolean;
  installed: boolean;
  shadow: boolean;
  managed: ManagedPlan;
}

/** What is there now, read only. */
export function channelState(d: ChannelDeps): ChannelState {
  const dir = path.join(d.home, "claude-marketplace");
  const files = marketplaceFiles(d.node, d.bin, d.home, d.version);
  const changed = Object.keys(files).filter((rel) => {
    try {
      return readFileSync(path.join(dir, rel), "utf8") !== files[rel];
    } catch {
      return true;
    }
  });
  const plugins = path.join(d.userHome, ".claude", "plugins");
  const known = readJson(path.join(plugins, "known_marketplaces.json"));
  const installed = readJson(path.join(plugins, "installed_plugins.json"))?.["plugins"];
  const servers = readJson(path.join(d.userHome, ".claude.json"))?.["mcpServers"];
  return { files, changed, marketplaceKnown: known?.[MARKETPLACE] !== undefined, installed: isObject(installed) && installed[PLUGIN_ID] !== undefined, shadow: isObject(servers) && servers[PLUGIN] !== undefined, managed: planManaged(readManaged(d.managed)) };
}

export function channelPlan(s: ChannelState, dir: string, managedFile: string): string[] {
  const plan: string[] = [];
  if (s.changed.length > 0) plan.push(`write the local marketplace in ${dir}`);
  if (!s.marketplaceKnown) plan.push(`claude plugin marketplace add ${dir}`);
  if (s.installed && s.changed.length > 0) plan.push(`claude plugin uninstall ${PLUGIN_ID} (our files changed)`);
  if (!s.installed || s.changed.length > 0) plan.push(`claude plugin install ${PLUGIN_ID}`);
  if (s.shadow) plan.push("back up ~/.claude.json, then claude mcp remove zenarch -s user (it shadows the plugin)");
  if ("changes" in s.managed && s.managed.changes.length > 0) plan.push(`allow the channel in ${managedFile} (one admin prompt, backup first): ${s.managed.changes.join("; ")}`);
  return plan;
}

function realDeps(): ChannelDeps {
  return {
    home: zenarchHome(),
    userHome: os.homedir(),
    node: process.execPath,
    bin: cliBin(),
    version: version(),
    claude: (args) => {
      // On Windows claude may be claude.exe or an npm claude.cmd: run it through the shell, every argument quoted.
      const win = process.platform === "win32";
      const opts = { encoding: "utf8", windowsHide: true, timeout: 120_000 } as const;
      const r = win ? spawnSync(["claude", ...args.map((a) => `"${a}"`)].join(" "), { ...opts, shell: true }) : spawnSync("claude", args, opts);
      return { status: r.error ? null : r.status, output: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
    },
    now: () => new Date(),
    managed: managedSettingsPath(),
    elevate: runElevated,
  };
}

export function runChannel(args: string[], io: Io, d: ChannelDeps = realDeps()): number {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--yes")) {
    io.err(USAGE);
    return 2;
  }
  const dir = path.join(d.home, "claude-marketplace");
  const s = channelState(d);
  const plan = channelPlan(s, dir, d.managed);
  if ("refused" in s.managed) io.err(`Managed settings ${d.managed}: ${s.managed.refused}. New chats keep the development flag.`);
  if (plan.length === 0) {
    io.out("The ZenArch channel plugin is already set up.");
    return 0;
  }
  io.out(`zenarch channel will:\n${plan.map((p) => `  - ${p}`).join("\n")}`);
  if (args[0] !== "--yes") {
    io.out("Nothing changed. Run again with --yes: zenarch channel --yes");
    return 0;
  }
  for (const [rel, content] of Object.entries(s.files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), content);
  }
  const run = (label: string, a: string[]): boolean => {
    const r = d.claude(a);
    if (r.status === 0) return (io.out(`  done: ${label}`), true);
    io.err(r.status === null ? "  failed: Claude Code (claude) was not found on PATH." : `  failed: ${label}\n${r.output}`);
    return false;
  };
  if (!s.marketplaceKnown && !run("marketplace added", ["plugin", "marketplace", "add", dir])) return 1;
  if (s.installed && s.changed.length > 0 && !run("old plugin removed", ["plugin", "uninstall", PLUGIN_ID])) return 1;
  if ((!s.installed || s.changed.length > 0) && !run("plugin installed", ["plugin", "install", PLUGIN_ID])) return 1;
  if (s.shadow) {
    const file = path.join(d.userHome, ".claude.json");
    const backup = `${file}.zenarch-backup-${d.now().toISOString().replace(/[-:.]/g, "")}`;
    if (existsSync(file)) copyFileSync(file, backup);
    if (!run(`hand-registered zenarch server removed (backup: ${backup})`, ["mcp", "remove", PLUGIN, "-s", "user"])) return 1;
  }
  if ("changes" in s.managed && s.managed.changes.length > 0) {
    if (!writeManaged(d.home, d.managed, s.managed.next, d.now(), d.elevate)) {
      io.err(`  failed: the admin prompt was declined or the copy failed; ${d.managed} is unchanged. New chats keep the development flag.`);
      return 1;
    }
    io.out(`  done: channel allowed in ${d.managed}`);
  }
  io.out(s.managed && "refused" in s.managed ? "Plugin ready; the channel is not allowed by managed settings (see above)." : "New chats from the cockpit now start quietly through the plugin.");
  return 0;
}
