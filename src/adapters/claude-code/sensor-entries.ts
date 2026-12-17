// The state of ZenArch's own hook entries in Claude Code's settings (P6-095), shared by `zenarch doctor` and the
// health check. Read only. The status line and the reply rule are not counted: events arrive without them.
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { OBSERVED_EVENTS, ourScripts, planInstall, readSettings } from "./setup.ts";
import type { SensorPaths } from "./setup.ts";

export interface SensorEntries {
  /** `none`: no entry of ours. `partial`: some are missing. `moved`: an entry names a script that is gone. */
  state: "none" | "partial" | "moved" | "installed" | "unreadable";
  expected: number;
  missing: number;
  /** Entries whose script file is not there any more. */
  gone: number;
  /** Entries that run another copy of ZenArch that is on this PC. */
  other: number;
}

/** One spelling of the folder of a script, so the same folder is never taken for another copy. */
function folderOf(script: string): string {
  let dir = path.resolve(path.dirname(script));
  try {
    dir = realpathSync.native(dir);
  } catch {
    // silent: not there: compare the written path.
  }
  return process.platform === "linux" ? dir : dir.toLowerCase();
}

/** Entries of another copy of ZenArch count, as long as their script still exists. */
export function sensorEntries(file: string, paths: SensorPaths): SensorEntries {
  const expected = OBSERVED_EVENTS.length + (paths.lock === undefined ? 0 : 2) + (paths.decide === undefined ? 0 : 1);
  try {
    const settings = readSettings(file);
    const missing = planInstall({ hooks: settings["hooks"] ?? {} }, paths).changes.filter((c) => /^add .* hook$/.test(c)).length;
    const scripts = ourScripts(settings);
    const gone = scripts.filter((script) => !existsSync(script)).length;
    const here = folderOf(paths.observe);
    const other = scripts.filter((script) => existsSync(script) && folderOf(script) !== here).length;
    return { state: missing === expected ? "none" : gone > 0 ? "moved" : missing > 0 ? "partial" : "installed", expected, missing, gone, other };
  } catch {
    return { state: "unreadable", expected, missing: 0, gone: 0, other: 0 };
  }
}
