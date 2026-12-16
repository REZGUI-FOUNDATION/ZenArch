// The state of ZenArch's own hook entries in Claude Code's settings (P6-095), shared by `zenarch doctor` and the
// health check. Read only. The status line and the reply rule are not counted: events arrive without them.
import { existsSync } from "node:fs";
import { OBSERVED_EVENTS, ourScripts, planInstall, readSettings } from "./setup.ts";
import type { SensorPaths } from "./setup.ts";

export interface SensorEntries {
  /** `none`: no entry of ours. `partial`: some are missing. `moved`: an entry names a script that is gone. */
  state: "none" | "partial" | "moved" | "installed" | "unreadable";
  expected: number;
  missing: number;
  /** Entries whose script file is not there any more. */
  gone: number;
}

/** Entries of another copy of ZenArch count, as long as their script still exists. */
export function sensorEntries(file: string, paths: SensorPaths): SensorEntries {
  const expected = OBSERVED_EVENTS.length + (paths.lock === undefined ? 0 : 2) + (paths.decide === undefined ? 0 : 1);
  try {
    const settings = readSettings(file);
    const missing = planInstall({ hooks: settings["hooks"] ?? {} }, paths).changes.filter((c) => /^add .* hook$/.test(c)).length;
    const gone = ourScripts(settings).filter((script) => !existsSync(script)).length;
    return { state: missing === expected ? "none" : gone > 0 ? "moved" : missing > 0 ? "partial" : "installed", expected, missing, gone };
  } catch {
    return { state: "unreadable", expected, missing: 0, gone: 0 };
  }
}
