// zenarch setup: install or remove the ZenArch sensors in Claude Code's user settings.json (#111).
// Shows the change first; writes only with --yes, after a backup of the old file.
// --check writes nothing and exits 1 when the sensors are missing or out of date (the recipe's test step, P5-036).
// Never touches the network, never runs `claude`, never reads credentials.
// Docs: see src/adapters/claude-code/setup.ts (hooks, statusline and settings pages).
import { codeLine } from "../core/problems.ts";
import path from "node:path";
import { claudeConfigDir, defaultEnv } from "../adapters/claude-code/discover.ts";
import { defaultSensorPaths, planInstall, planRemove, readSettings, writeSettings } from "../adapters/claude-code/setup.ts";
import { recordAccepted } from "../adapters/claude-code/sensors-accepted.ts";
import { planPolicy, planPolicyRemove } from "../adapters/claude-code/setup-policy.ts";
import { zenarchHome } from "../core/paths.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch setup [--policy] [--remove] [--yes] [--check] [--settings <file>]";
// The policy hook (P2-116) is opt-in until the live check P2-117: only `--policy` adds it.
const POLICY_SCRIPT = path.join(path.dirname(defaultSensorPaths().observe), "policy.mjs");

export function claudeSettingsFile(): string {
  return path.join(claudeConfigDir(defaultEnv()), "settings.json");
}

export function runSetup(args: string[], io: Io): number {
  let yes = false;
  let remove = false;
  let policy = false;
  let check = false;
  let settings = claudeSettingsFile();
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--yes" || a === "-y") yes = true;
    else if (a === "--remove") remove = true;
    else if (a === "--policy") policy = true;
    else if (a === "--check") check = true;
    else if (a === "--settings" && args[i + 1] !== undefined) settings = path.resolve(args[++i]!);
    else {
      io.err(USAGE);
      return 2;
    }
  }
  try {
    const current = readSettings(settings);
    const base = remove ? planRemove(current) : planInstall(current, defaultSensorPaths());
    const extra = remove ? planPolicyRemove(base.next, zenarchHome()) : policy ? planPolicy(base.next, POLICY_SCRIPT, zenarchHome()) : { next: base.next, changes: [] };
    const next = extra.next;
    const changes = [...base.changes, ...extra.changes];
    if (check) {
      const missing = planInstall(current, defaultSensorPaths()).changes;
      io.out(missing.length === 0 ? `ZenArch sensors are installed in ${settings}` : `ZenArch sensors are missing in ${settings}:\n${missing.map((c) => `  - ${c}`).join("\n")}`);
      return missing.length === 0 ? 0 : 1;
    }
    io.out(`Claude Code settings: ${settings}`);
    io.out(changes.length > 0 ? changes.map((c) => `  - ${c}`).join("\n") : "  (no changes needed)");
    // The human's yes or removal, for a later repair (P6-098). Only for the file ZenArch watches.
    const remember = (): void => {
      if (settings === claudeSettingsFile()) recordAccepted(zenarchHome(), remove ? false : defaultSensorPaths());
    };
    if (changes.length === 0) {
      if (yes) remember();
      return 0;
    }
    if (!yes) {
      io.out(`Nothing written. Run again with --yes to apply: zenarch setup${policy && !remove ? " --policy" : ""}${remove ? " --remove" : ""} --yes`);
      return 0;
    }
    const backup = writeSettings(settings, next);
    remember();
    io.out(backup ? `Written. Backup: ${backup}` : "Written (the file did not exist, no backup).");
    if (!remove) io.out("Permission requests of Claude Code also show in Needs you; Claude Code's own prompt stays. What this changes: docs/decisions.md");
    if (!remove) io.out("New Claude Code sessions now report to ZenArch. Start it with: zenarch");
    if (policy && !remove) io.out("The policy hook checks every tool call from the next session; it watches for three days before it asks (see docs/design/P2-030-policy-engine.md).");
    return 0;
  } catch (error) {
    io.err(`Error: ${(error as Error).message}`);
    io.err(codeLine("ZEN-CONN-01", "zenarch doctor"));
    return 1;
  }
}
