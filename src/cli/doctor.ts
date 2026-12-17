// zenarch doctor: a one-screen check of what ZenArch needs (#111). Read only; it changes nothing.
import { codeLine } from "../core/problems.ts";
import { existsSync, readdirSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { sensorEntries } from "../adapters/claude-code/sensor-entries.ts";
import type { SensorEntries } from "../adapters/claude-code/sensor-entries.ts";
import { defaultSensorPaths } from "../adapters/claude-code/setup.ts";
import { readHomeAcl, sidLabel } from "../core/home-acl.ts";
import { zenarchHome } from "../core/paths.ts";
import { DEFAULT_PORT } from "../server/http.ts";
import { UI_DIR } from "../server/serve.ts";
import type { Io } from "./main.ts";
import { claudeSettingsFile } from "./setup.ts";

type Check = { ok: boolean; name: string; detail: string };

export function hasEvents(home: string): boolean {
  const dir = path.join(home, "events");
  return existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".jsonl"));
}

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

/** Windows only (P2-120): who else may read the data home. Read only: the ACL is never changed. */
export function homeAccess(home: string, read = readHomeAcl): Check | undefined {
  if (process.platform !== "win32" || !existsSync(home)) return undefined;
  const r = read(home);
  if (!r.ok) return { ok: true, name: "Data home access", detail: `not checked: ${r.why}` };
  return r.others.length === 0
    ? { ok: true, name: "Data home access", detail: "only you, SYSTEM and Administrators can read it" }
    : { ok: false, name: "Data home access", detail: `also readable by ${r.others.map(sidLabel).join(", ")}; remove them in the folder's Security tab, or set ZENARCH_HOME to a private folder` };
}

function sensorDetail(e: SensorEntries, settings: string): string {
  if (e.state === "installed") return `installed in ${settings}`;
  if (e.state === "none") return "not installed (optional): zenarch setup";
  if (e.state === "unreadable") return `${settings} cannot be read as settings; it is left alone`;
  if (e.state === "moved") return `${e.gone} of them name a script that is gone: zenarch setup`;
  return `${e.missing} of ${e.expected} are missing: zenarch setup`;
}

/** The code of the first check that is not ok (P6-143). Node.js and the built screen are what the server needs to start. */
const doctorCode = (name: string): string => (name === "Sensor files" ? "ZEN-SENS-03" : name === "Data home access" ? "ZEN-SERVE-06" : "ZEN-SERVE-07");

export async function runDoctor(args: string[], io: Io): Promise<number> {
  if (args.length > 0) {
    io.err("Usage: zenarch doctor");
    return 2;
  }
  const major = Number(process.versions.node.split(".")[0]);
  const home = zenarchHome();
  const sensors = defaultSensorPaths();
  const settings = claudeSettingsFile();
  // The same reading as the health check of the server (P6-095).
  const hooks = sensorEntries(settings, sensors);
  const free = await portFree(DEFAULT_PORT);
  const checks: Check[] = [
    { ok: major >= 24, name: "Node.js", detail: `${process.versions.node} (needs 24 or newer)` },
    { ok: true, name: "Data home", detail: existsSync(home) ? `${home}${hasEvents(home) ? "" : " (no events yet)"}` : `${home} (not created yet)` },
    { ok: existsSync(sensors.observe) && existsSync(sensors.statusline), name: "Sensor files", detail: path.dirname(sensors.observe) },
    { ok: hooks.state === "installed", name: "Claude Code sensors", detail: sensorDetail(hooks, settings) },
    { ok: free, name: "Port", detail: `127.0.0.1:${DEFAULT_PORT}${free ? " is free" : " is in use (ZenArch may already be running)"}` },
    { ok: existsSync(path.join(UI_DIR, "index.html")), name: "UI build", detail: UI_DIR },
  ];
  const access = homeAccess(home);
  if (access !== undefined) checks.push(access);
  for (const c of checks) io.out(`${c.ok ? "ok  " : "warn"}  ${c.name.padEnd(20)}${c.detail}`);
  const bad = checks.filter((c) => !c.ok && c.name !== "Claude Code sensors" && c.name !== "Port");
  io.out(bad.length === 0 ? "\nZenArch is ready. Try: zenarch demo" : `\n${bad.length} problem(s) above. To see what ZenArch can repair: zenarch repair`);
  if (bad.length > 0) io.out(codeLine(doctorCode(bad[0]!.name), "zenarch repair"));
  return bad.length === 0 ? 0 : 1;
}
