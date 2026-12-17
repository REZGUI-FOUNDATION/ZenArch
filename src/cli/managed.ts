// Allow the ZenArch channel in Claude Code's managed settings (P1-072, part 2), with one admin prompt.
// The file is system-wide, so writing it needs an administrator: UAC on Windows, sudo on macOS and Linux.
// Merge only: every other key stays; an unreadable file or channels turned off by an admin are left alone.
// A backup <file>.zenarch-backup-<stamp> is made by the same elevated command before the copy.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MARKETPLACE, PLUGIN } from "../adapters/claude-code/channel-plugin.ts";

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

export type ManagedPlan = { next: Json; changes: string[] } | { refused: string };

/** The managed settings with our channel allowed. Pure; `text` is the file content or undefined when missing. */
export function planManaged(text: string | undefined): ManagedPlan {
  let current: Json = {};
  if (text !== undefined && text.trim() !== "") {
    let v: unknown;
    try {
      v = JSON.parse(text);
    } catch {
      return { refused: "it is not valid JSON, so it was left alone" };
    }
    if (!isObject(v)) return { refused: "it is not a JSON object, so it was left alone" };
    current = v;
  }
  if (current["channelsEnabled"] === false) return { refused: "an administrator turned channels off (channelsEnabled: false); left alone" };
  const list = current["allowedChannelPlugins"];
  if (list !== undefined && !Array.isArray(list)) return { refused: "allowedChannelPlugins is not a list; fix it by hand first" };
  const next = structuredClone(current);
  const changes: string[] = [];
  if (next["channelsEnabled"] !== true) {
    next["channelsEnabled"] = true;
    changes.push("channelsEnabled: true");
  }
  const allowed: unknown[] = Array.isArray(next["allowedChannelPlugins"]) ? (next["allowedChannelPlugins"] as unknown[]) : [];
  if (!allowed.some((e) => isObject(e) && e["marketplace"] === MARKETPLACE && e["plugin"] === PLUGIN)) {
    allowed.push({ marketplace: MARKETPLACE, plugin: PLUGIN });
    next["allowedChannelPlugins"] = allowed;
    changes.push(`allowedChannelPlugins: add ${PLUGIN}@${MARKETPLACE}`);
  }
  return { next, changes };
}

export function readManaged(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    // silent: a file that cannot be read reads as absent
    return undefined;
  }
}


/** The elevated command that backs up the file (if any) and copies the new one in. Pure. */
export function elevatedScript(platform: NodeJS.Platform, source: string, target: string, stamp: string): string {
  const backup = `${target}.zenarch-backup-${stamp}`;
  // Single quotes: PowerShell doubles a quote inside, sh closes and reopens around it.
  const sq = (v: string): string => `'${v.replace(/'/g, platform === "win32" ? "''" : "'\\''")}'`;
  if (platform === "win32") {
    return [`$ErrorActionPreference = 'Stop'`, `New-Item -ItemType Directory -Force -Path ${sq(path.win32.dirname(target))} | Out-Null`, `if (Test-Path -LiteralPath ${sq(target)}) { Copy-Item -LiteralPath ${sq(target)} -Destination ${sq(backup)} }`, `Copy-Item -LiteralPath ${sq(source)} -Destination ${sq(target)} -Force`].join("\n");
  }
  return `set -e; mkdir -p ${sq(path.posix.dirname(target))}; if [ -f ${sq(target)} ]; then cp ${sq(target)} ${sq(backup)}; fi; cp ${sq(source)} ${sq(target)}; chmod 644 ${sq(target)}`;
}

/** Runs the script as administrator: one UAC prompt (Windows) or one sudo prompt (macOS, Linux). True on success. */
export function runElevated(script: string): boolean {
  if (process.platform === "win32") {
    const inner = Buffer.from(script, "utf16le").toString("base64");
    const outer = `$p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${inner}'; exit $p.ExitCode`;
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(outer, "utf16le").toString("base64")], { stdio: "ignore", windowsHide: true, timeout: 300_000 });
    return r.status === 0;
  }
  return spawnSync("sudo", ["sh", "-c", script], { stdio: "inherit", timeout: 300_000 }).status === 0;
}

/** Writes the merged file next to the data home, then copies it in with one admin prompt. */
export function writeManaged(home: string, target: string, next: Json, now: Date, elevate: (script: string) => boolean = runElevated): boolean {
  const source = path.join(home, "managed-settings.next.json");
  mkdirSync(home, { recursive: true });
  writeFileSync(source, `${JSON.stringify(next, null, 2)}\n`);
  const stamp = now.toISOString().replace(/[-:.]/g, "");
  return elevate(elevatedScript(process.platform, source, target, stamp));
}
