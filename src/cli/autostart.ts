// zenarch autostart on|off|status: start the ZenArch server at login (opt-in, #111).
// Per user only: no admin rights, nothing system-wide, no scheduled task, no systemd.
// `zenarch serve` never opens the browser, so it is the right command to run at login.
// Tests only: ZENARCH_AUTOSTART_DIR replaces the folder that holds the autostart file.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch autostart on|off|status [--yes]";
const MAC_LABEL = "io.github.rezgui-foundation.zenarch";

export type Platform = "win32" | "darwin" | "linux";

/** Folder and file name of our autostart entry. Pure: platform, env and home are parameters. */
export function autostartFile(platform: Platform, env: Record<string, string | undefined>, home: string): string {
  const name = platform === "win32" ? "ZenArch.cmd" : platform === "darwin" ? `${MAC_LABEL}.plist` : "zenarch.desktop";
  const override = env["ZENARCH_AUTOSTART_DIR"];
  if (override) return path.join(override, name);
  if (platform === "win32") return path.win32.join(env["APPDATA"] || path.win32.join(home, "AppData", "Roaming"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup", name);
  if (platform === "darwin") return path.posix.join(home, "Library", "LaunchAgents", name);
  return path.posix.join(env["XDG_CONFIG_HOME"] || path.posix.join(home, ".config"), "autostart", name);
}

const xml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const desktopArg = (s: string): string => `"${s.replace(/[\\"`$]/g, "\\$&").replace(/%/g, "%%")}"`;

/** File content that runs `<node> <bin> serve` at login. Pure. */
export function autostartContent(platform: Platform, node: string, bin: string): string {
  if (platform === "win32") {
    const q = (s: string): string => `"${s.replace(/%/g, "%%")}"`;
    // The launcher starts the server detached with no window and exits, so no console stays (#169).
    return `@echo off\r\nstart "" /min ${q(node)} ${q(bin)} --no-open --no-wait\r\n`;
  }
  if (platform === "darwin") {
    const args = [node, bin, "serve"].map((a) => `    <string>${xml(a)}</string>`).join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n  <key>Label</key>\n  <string>${MAC_LABEL}</string>\n  <key>ProgramArguments</key>\n  <array>\n${args}\n  </array>\n  <key>RunAtLoad</key>\n  <true/>\n</dict>\n</plist>\n`;
  }
  return `[Desktop Entry]\nType=Application\nName=ZenArch\nComment=ZenArch local cockpit (read only server)\nExec=${desktopArg(node)} ${desktopArg(bin)} serve\nTerminal=false\nX-GNOME-Autostart-enabled=true\n`;
}

/** The running CLI entry: zenarch.ts in the sources, zenarch.js in the built package. */
export function cliBin(): string {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const js = path.join(dir, "zenarch.js");
  return existsSync(js) ? js : path.join(dir, "zenarch.ts");
}

function currentPlatform(): Platform {
  return process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";
}

/** Writes the autostart file for this user (on by default since 14/12/2026, #169). Returns its path; throws on failure. */
export function writeAutostart(): string {
  const platform = currentPlatform();
  const file = autostartFile(platform, process.env, homedir());
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, autostartContent(platform, process.execPath, cliBin()));
  return file;
}

export function runAutostart(args: string[], io: Io): number {
  const [action, ...flags] = args;
  const yes = flags.includes("--yes");
  if ((action !== "on" && action !== "off" && action !== "status") || flags.some((f) => f !== "--yes")) {
    io.err(USAGE);
    return 2;
  }
  const platform = currentPlatform();
  const file = autostartFile(platform, process.env, homedir());
  const present = existsSync(file);
  if (action === "status") {
    io.out(`Autostart: ${present ? "on" : "off"}\n  ${file}`);
    return 0;
  }
  const mac = platform === "darwin";
  if (action === "on") {
    const content = autostartContent(platform, process.execPath, cliBin());
    if (!yes) {
      io.out(`Would write ${file}:\n\n${content}\nNothing written. Run again with --yes.`);
      return 0;
    }
    try {
      writeAutostart();
    } catch (e) {
      io.err(`Cannot write ${file}: ${(e as Error).message}`);
      return 1;
    }
    io.out(`Autostart is on: ZenArch starts at your next login (no browser opens).\n  ${file}`);
    if (mac) io.out(`Optional, to start it now: launchctl load ${file}`);
    return 0;
  }
  if (!present) {
    io.out(`Autostart is already off (no file at ${file}).`);
    return 0;
  }
  if (!yes) {
    io.out(`Would delete ${file}\nNothing deleted. Run again with --yes.`);
    return 0;
  }
  try {
    rmSync(file);
  } catch (e) {
    io.err(`Cannot delete ${file}: ${(e as Error).message}`);
    return 1;
  }
  io.out(`Autostart is off. Deleted ${file}`);
  if (mac) io.out(`Optional, if it is loaded now: launchctl unload ${file}`);
  return 0;
}

