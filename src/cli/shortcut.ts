// zenarch shortcut on|off (#169): a "ZenArch" icon that opens the cockpit with no window left open.
// Windows: desktop + Start menu .lnk (PowerShell, WScript.Shell). Linux: .desktop in the menu and on the desktop.
// macOS: ~/Applications/ZenArch.app with the brand icon (Contents/Resources/ZenArch.icns, P1-016). Per user only, no admin rights.
// The icon runs `zenarch --no-wait` (on Windows through wscript.exe and assets/zenarch-launch.js, no window); the first `zenarch` adds it once (marker <home>/shortcut-added).
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cliBin, desktopArg, type Platform } from "./autostart.ts";
import { appIcns } from "./icns.ts";
import type { Io } from "./main.ts";
import { say } from "./say.ts";

const MARKER = "shortcut-added";
const ps = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/** The brand icon shipped in the package: .ico for Windows, .png elsewhere. */
export function iconFile(ext: "ico" | "png"): string {
  const assets = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "assets");
  return path.join(assets, ext === "ico" ? "zenarch.ico" : "zenarch-256.png");
}

/** The icon launcher run by wscript.exe on Windows (P1-019). */
export const launcherScript = (): string => path.join(path.dirname(iconFile("ico")), "zenarch-launch.js");

/**
 * PowerShell that adds (on) or removes (off) both .lnk files. Pure.
 * The icon runs wscript.exe (no console) with our launcher, which starts node hidden: node is a console
 * program, so a .lnk on node.exe showed a console button on the taskbar for about a second (P1-019).
 * Without wscript.exe (Windows Script Host turned off) it falls back to node.exe, minimized.
 */
export function windowsScript(on: boolean, node: string, bin: string, icon: string, launcher: string = launcherScript()): string {
  const lines = ["$ErrorActionPreference = 'Stop'", "$w = Join-Path $env:SystemRoot 'System32\\wscript.exe'", "foreach ($f in 'Desktop','Programs') {", "  $p = Join-Path ([Environment]::GetFolderPath($f)) 'ZenArch.lnk'"];
  if (!on) lines.push("  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p }");
  else {
    lines.push(
      "  $l = (New-Object -ComObject WScript.Shell).CreateShortcut($p)",
      `  if (Test-Path -LiteralPath $w) { $l.TargetPath = $w; $l.Arguments = ${ps(`//E:JScript "${launcher}" "${node}" "${bin}" --no-wait`)} }`,
      `  else { $l.TargetPath = ${ps(node)}; $l.Arguments = ${ps(`"${bin}" --no-wait`)} }`,
      `  $l.IconLocation = ${ps(`${icon},0`)}`,
      "  $l.WindowStyle = 7",
      "  $l.Description = 'ZenArch'",
      "  $l.Save()",
    );
  }
  return [...lines, "}"].join("\n");
}

/** Info.plist of ZenArch.app; CFBundleIconFile names Contents/Resources/ZenArch.icns. Pure. */
export function macInfoPlist(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>CFBundleName</key><string>ZenArch</string><key>CFBundleExecutable</key><string>ZenArch</string><key>CFBundleIconFile</key><string>ZenArch</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>\n`;
}

/** Linux .desktop entry or the macOS app launcher script. Pure. */
export function launcherContent(platform: Exclude<Platform, "win32">, node: string, bin: string, icon: string): string {
  if (platform === "darwin") return `#!/bin/sh\nexec '${node.replace(/'/g, "'\\''")}' '${bin.replace(/'/g, "'\\''")}' --no-wait\n`;
  return `[Desktop Entry]\nType=Application\nName=ZenArch\nComment=Open the ZenArch cockpit\nExec=${desktopArg(node)} ${desktopArg(bin)} --no-wait\nIcon=${icon}\nTerminal=false\nCategories=Development;\n`;
}

function posixFiles(platform: Exclude<Platform, "win32">, home: string, env: Record<string, string | undefined>): string[] {
  if (platform === "darwin") return [path.posix.join(home, "Applications", "ZenArch.app")];
  const data = env["XDG_DATA_HOME"] || path.posix.join(home, ".local", "share");
  const files = [path.posix.join(data, "applications", "zenarch.desktop")];
  if (existsSync(path.posix.join(home, "Desktop"))) files.push(path.posix.join(home, "Desktop", "zenarch.desktop"));
  return files;
}

/** Adds or removes the shortcut. Throws on failure. */
export function applyShortcut(on: boolean, platform: Platform = currentPlatform()): void {
  const node = process.execPath;
  const bin = cliBin();
  if (platform === "win32") {
    const encoded = Buffer.from(windowsScript(on, node, bin, iconFile("ico")), "utf16le").toString("base64");
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], { stdio: "ignore", windowsHide: true, timeout: 30_000 });
    return;
  }
  for (const file of posixFiles(platform, homedir(), process.env)) {
    if (!on) rmSync(file, { recursive: true, force: true });
    else if (platform === "darwin") {
      const exe = path.posix.join(file, "Contents", "MacOS", "ZenArch");
      mkdirSync(path.posix.dirname(exe), { recursive: true });
      writeFileSync(path.posix.join(file, "Contents", "Info.plist"), macInfoPlist());
      mkdirSync(path.posix.join(file, "Contents", "Resources"), { recursive: true });
      writeFileSync(path.posix.join(file, "Contents", "Resources", "ZenArch.icns"), appIcns(readFileSync(iconFile("png"))));
      writeFileSync(exe, launcherContent(platform, node, bin, ""));
      chmodSync(exe, 0o755);
    } else {
      mkdirSync(path.posix.dirname(file), { recursive: true });
      writeFileSync(file, launcherContent(platform, node, bin, iconFile("png")), { mode: 0o755 });
    }
  }
}

function currentPlatform(): Platform {
  return process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";
}

/** Once per data home, on the first interactive `zenarch`: add the icon. True if added now. */
export function shortcutOnFirstRun(home: string, apply: (on: boolean) => void = applyShortcut): boolean {
  const marker = path.join(home, MARKER);
  if (existsSync(marker)) return false;
  writeFileSync(marker, "The first zenarch added the ZenArch icon. Remove it with: zenarch shortcut off\n");
  try {
    apply(true);
    return true;
  } catch {
    return false;
  }
}

export function runShortcut(args: string[], io: Io, apply: (on: boolean) => void = applyShortcut): number {
  if (args.length !== 1 || (args[0] !== "on" && args[0] !== "off")) {
    io.err("Usage: zenarch shortcut on|off");
    return 2;
  }
  try {
    apply(args[0] === "on");
  } catch (e) {
    io.err(`Shortcut: ${(e as Error).message.split("\n")[0]}`);
    return 1;
  }
  io.out(say(args[0] === "on" ? "iconOn" : "iconOff"));
  return 0;
}
