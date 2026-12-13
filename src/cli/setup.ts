// zenarch setup: install or remove the ZenArch sensors in Claude Code's user settings.json (#111).
// Shows the change first; writes only with --yes, after a backup of the old file.
// Never touches the network, never runs `claude`, never reads credentials.
// Docs: see src/adapters/claude-code/setup.ts (hooks, statusline and settings pages).
import path from "node:path";
import { claudeConfigDir, defaultEnv } from "../adapters/claude-code/discover.ts";
import { defaultSensorPaths, planInstall, planRemove, readSettings, writeSettings } from "../adapters/claude-code/setup.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch setup [--remove] [--yes] [--settings <file>]";

export function claudeSettingsFile(): string {
  return path.join(claudeConfigDir(defaultEnv()), "settings.json");
}

export function runSetup(args: string[], io: Io): number {
  let yes = false;
  let remove = false;
  let settings = claudeSettingsFile();
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--yes" || a === "-y") yes = true;
    else if (a === "--remove") remove = true;
    else if (a === "--settings" && args[i + 1] !== undefined) settings = path.resolve(args[++i]!);
    else {
      io.err(USAGE);
      return 2;
    }
  }
  try {
    const current = readSettings(settings);
    const { next, changes } = remove ? planRemove(current) : planInstall(current, defaultSensorPaths());
    io.out(`Claude Code settings: ${settings}`);
    io.out(changes.length > 0 ? changes.map((c) => `  - ${c}`).join("\n") : "  (no changes needed)");
    if (changes.length === 0) return 0;
    if (!yes) {
      io.out(`Nothing written. Run again with --yes to apply: zenarch setup${remove ? " --remove" : ""} --yes`);
      return 0;
    }
    const backup = writeSettings(settings, next);
    io.out(backup ? `Written. Backup: ${backup}` : "Written (the file did not exist, no backup).");
    if (!remove) io.out("New Claude Code sessions now report to ZenArch. Start it with: zenarch");
    return 0;
  } catch (error) {
    io.err(`Error: ${(error as Error).message}`);
    return 1;
  }
}
