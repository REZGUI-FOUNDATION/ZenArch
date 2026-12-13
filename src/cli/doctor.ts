// zenarch doctor: a one-screen check of what ZenArch needs (#111). Read only; it changes nothing.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { defaultSensorPaths } from "../adapters/claude-code/setup.ts";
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

export async function runDoctor(args: string[], io: Io): Promise<number> {
  if (args.length > 0) {
    io.err("Usage: zenarch doctor");
    return 2;
  }
  const major = Number(process.versions.node.split(".")[0]);
  const home = zenarchHome();
  const sensors = defaultSensorPaths();
  const settings = claudeSettingsFile();
  const settingsText = existsSync(settings) ? readFileSync(settings, "utf8") : "";
  // Any ZenArch observer counts: from a checkout (src) or an installed package (dist).
  const installed = /(?:src|dist)[\\/]+sensors[\\/]+observe\.mjs/.test(settingsText);
  const free = await portFree(DEFAULT_PORT);
  const checks: Check[] = [
    { ok: major >= 24, name: "Node.js", detail: `${process.versions.node} (needs 24 or newer)` },
    { ok: true, name: "Data home", detail: existsSync(home) ? `${home}${hasEvents(home) ? "" : " (no events yet)"}` : `${home} (not created yet)` },
    { ok: existsSync(sensors.observe) && existsSync(sensors.statusline), name: "Sensor files", detail: path.dirname(sensors.observe) },
    { ok: installed, name: "Claude Code sensors", detail: installed ? `installed in ${settings}` : `not installed (optional): zenarch setup` },
    { ok: free, name: "Port", detail: `127.0.0.1:${DEFAULT_PORT}${free ? " is free" : " is in use (ZenArch may already be running)"}` },
    { ok: existsSync(path.join(UI_DIR, "index.html")), name: "UI build", detail: UI_DIR },
  ];
  for (const c of checks) io.out(`${c.ok ? "ok  " : "warn"}  ${c.name.padEnd(20)}${c.detail}`);
  const bad = checks.filter((c) => !c.ok && c.name !== "Claude Code sensors" && c.name !== "Port");
  io.out(bad.length === 0 ? "\nZenArch is ready. Try: zenarch demo" : `\n${bad.length} problem(s) above.`);
  return bad.length === 0 ? 0 : 1;
}
