// Installs or removes the ZenArch sensors in Claude Code's user settings.json.
// Usage: node scripts/claude-setup.ts [--write | --remove] [--settings <file>]
//   (no flag)  dry run: shows the settings file and the changes, writes nothing
//   --write    apply the install (a backup of the old file is made first)
//   --remove   apply the removal (also backed up); gives your own status line back
//   --settings use this file instead of <claude config dir>/settings.json
// Never touches the network, never runs `claude`, never reads credentials.
// Docs: see src/adapters/claude-code/setup.ts (hooks, statusline and settings pages).

import path from "node:path";

import { claudeConfigDir, defaultEnv } from "../src/adapters/claude-code/discover.ts";
import { defaultSensorPaths, planInstall, planRemove, readSettings, writeSettings } from "../src/adapters/claude-code/setup.ts";

const USAGE = "Usage: node scripts/claude-setup.ts [--write | --remove] [--settings <file>]";

function parse(argv: string[]): { write: boolean; remove: boolean; settings: string } | undefined {
  let write = false;
  let remove = false;
  let settings = path.join(claudeConfigDir(defaultEnv()), "settings.json");
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--write") write = true;
    else if (arg === "--remove") remove = true;
    else if (arg === "--settings" && argv[i + 1] !== undefined) settings = path.resolve(argv[++i] as string);
    else return undefined;
  }
  return write && remove ? undefined : { write, remove, settings };
}

const opts = parse(process.argv.slice(2));
if (!opts) {
  console.error(USAGE);
  process.exit(2);
}

try {
  const current = readSettings(opts.settings);
  const { next, changes } = opts.remove ? planRemove(current) : planInstall(current, defaultSensorPaths());
  console.log(`Settings file: ${opts.settings}`);
  console.log(changes.length > 0 ? changes.map((c) => `  - ${c}`).join("\n") : "  (no changes needed)");
  if (!opts.write && !opts.remove) {
    console.log("Nothing written. Run with --write to apply.");
  } else if (changes.length > 0) {
    const backup = writeSettings(opts.settings, next);
    console.log(backup ? `Written. Backup: ${backup}` : "Written (the file did not exist, no backup).");
  }
} catch (error) {
  console.error(`Error: ${(error as Error).message}`);
  process.exit(1);
}
