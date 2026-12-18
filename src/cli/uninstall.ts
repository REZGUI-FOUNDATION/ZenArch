// zenarch uninstall (P1-065): one command undoes what ZenArch added outside its data folder.
// Autostart off, the icon removed, our Claude Code hooks and status line removed (backup first).
// Shows the plan first; changes only with --yes. The data folder stays; npm removes the program.
import { existsSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { forgetAccepted } from "../adapters/claude-code/sensors-accepted.ts";
import { planRemove, readSettings, writeSettings } from "../adapters/claude-code/setup.ts";
import { MARKETPLACE, PLUGIN_ID } from "../adapters/claude-code/channel-plugin.ts";
import { zenarchHome } from "../core/paths.ts";
import { autostartFile, legacyAutostartFile, type Platform } from "./autostart.ts";
import type { Io } from "./main.ts";
import { claudeSettingsFile } from "./setup.ts";
import { applyShortcut } from "./shortcut.ts";

/** The folder `zenarch channel` writes: there only when the chat plugin was set up. */
const MARKETPLACE_DIR = "claude-marketplace";

const USAGE = "Usage: zenarch uninstall [--yes]";

export interface UninstallDeps {
  autostart: string;
  settings: string;
  home: string;
  removeIcon(): void;
}

function realDeps(): UninstallDeps {
  const platform: Platform = process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";
  const file = autostartFile(platform, process.env, homedir());
  // Before P1-080 Windows used ZenArch.cmd: remove that one when it is the only entry.
  const autostart = platform === "win32" && !existsSync(file) && existsSync(legacyAutostartFile(file)) ? legacyAutostartFile(file) : file;
  return { autostart, settings: claudeSettingsFile(), home: zenarchHome(), removeIcon: () => applyShortcut(false) };
}

/** The setup changes in one short line: the per-event hook lines become one count. */
function summary(changes: string[]): string {
  const hooks = changes.filter((c) => / observer hook$/.test(c));
  const rest = changes.filter((c) => !/ observer hook$/.test(c));
  return [...(hooks.length > 0 ? [`remove ${hooks.length} observer hook${hooks.length > 1 ? "s" : ""}`] : []), ...rest].join("; ");
}

export function runUninstall(args: string[], io: Io, deps: UninstallDeps = realDeps()): number {
  const yes = args.length === 1 && (args[0] === "--yes" || args[0] === "-y");
  if (args.length > 1 || (args.length === 1 && !yes)) {
    io.err(USAGE);
    return 2;
  }
  let hooks: { next: Record<string, unknown>; changes: string[] };
  try {
    hooks = planRemove(readSettings(deps.settings));
  } catch (e) {
    io.err(`Claude Code settings: ${(e as Error).message}`);
    return 1;
  }
  const auto = existsSync(deps.autostart);
  const plan = [
    auto ? `turn autostart off: delete ${deps.autostart}` : "autostart: already off",
    "remove the ZenArch icon (desktop and apps menu)",
    hooks.changes.length > 0 ? `Claude Code (${deps.settings}, backup first): ${summary(hooks.changes)}` : "Claude Code: no ZenArch hooks found",
  ];
  io.out(`zenarch uninstall will:\n${plan.map((p) => `  - ${p}`).join("\n")}\nYour data folder stays: ${deps.home}`);
  if (!yes) {
    io.out("Nothing changed. Run again with --yes: zenarch uninstall --yes");
    return 0;
  }
  let failed = 0;
  const step = (label: string, fn: () => string | void): void => {
    try {
      const note = fn();
      io.out(`  done: ${label}${note ? ` (${note})` : ""}`);
    } catch (e) {
      failed++;
      io.err(`  failed: ${label}: ${(e as Error).message.split("\n")[0]}`);
    }
  };
  if (auto) step("autostart off", () => rmSync(deps.autostart));
  step("icon removed", () => deps.removeIcon());
  if (hooks.changes.length > 0) step("Claude Code hooks removed", () => {
    const backup = writeSettings(deps.settings, hooks.next);
    forgetAccepted(deps.home); // a later install must not put back what the human removed now
    return `backup: ${backup}`;
  });
  if (existsSync(path.join(deps.home, MARKETPLACE_DIR))) {
    io.out(`You also used "zenarch channel". To remove the chat plugin and its skill: claude plugin uninstall ${PLUGIN_ID}, then claude plugin marketplace remove ${MARKETPLACE}. The two lines it added to Claude Code's managed settings stay until you remove them as admin (a backup is next to that file).`);
  }
  io.out(`Last steps, if you want them: zenarch stop, then npm uninstall -g zenarch. Delete ${deps.home} to remove your data.`);
  return failed > 0 ? 1 : 0;
}
