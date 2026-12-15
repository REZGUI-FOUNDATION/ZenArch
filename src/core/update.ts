// Update checks: version compare, the update.json settings and the one registry call.
// The only network call here is a plain GET for the latest version of the zenarch package.
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type UpdateMode = "off" | "notify" | "auto";
export interface UpdateConfig {
  mode: UpdateMode;
  lastCheck?: string;
  latest?: string;
}

export const REGISTRY_URL = "https://registry.npmjs.org/zenarch/latest";
/**
 * False until we publish zenarch on npm. Anyone could take the name before that, so until then ZenArch never asks
 * the registry about it and never offers to install it. Set it to true in the PR that publishes the package.
 */
export const ON_NPM: boolean = false;
export const FETCH_TIMEOUT_MS = 10_000;

/** Parse "x.y.z" (a leading "v" and any "-pre" or "+build" tail are ignored). Null if not numeric. */
function parse(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Negative if a < b, 0 if equal, positive if a > b. Unparseable versions throw. */
export function compareVersions(a: string, b: string): number {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) throw new Error(`Not a version: "${x ? b : a}"`);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return 0;
}

const MODES: readonly string[] = ["off", "notify", "auto"];

export function updateConfigPath(home: string): string {
  return path.join(home, "update.json");
}

/** Read <home>/update.json. A missing or invalid file gives the defaults (mode "off"). */
export function readUpdateConfig(home: string): UpdateConfig {
  try {
    const raw: unknown = JSON.parse(readFileSync(updateConfigPath(home), "utf8"));
    if (typeof raw !== "object" || raw === null) return { mode: "off" };
    const o = raw as Record<string, unknown>;
    const cfg: UpdateConfig = { mode: typeof o["mode"] === "string" && MODES.includes(o["mode"]) ? (o["mode"] as UpdateMode) : "off" };
    if (typeof o["lastCheck"] === "string" && !Number.isNaN(Date.parse(o["lastCheck"]))) cfg.lastCheck = o["lastCheck"];
    if (typeof o["latest"] === "string" && parse(o["latest"])) cfg.latest = o["latest"];
    return cfg;
  } catch {
    return { mode: "off" };
  }
}

export function writeUpdateConfig(home: string, cfg: UpdateConfig): void {
  writeFileSync(updateConfigPath(home), `${JSON.stringify(cfg, null, 2)}\n`);
}

/** Append one line to <home>/update.log. */
export function appendUpdateLog(home: string, line: string): void {
  appendFileSync(path.join(home, "update.log"), `${line}\n`);
}

/** GET the registry and return only the `version` string. Nothing else is read or kept. */
export async function fetchLatest(fetchFn?: typeof fetch): Promise<string> {
  if (!ON_NPM && fetchFn === undefined) throw new Error("zenarch is not on the npm registry yet");
  const res = await (fetchFn ?? fetch)(REGISTRY_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (res.status === 404) throw new Error("zenarch is not on the npm registry yet");
  if (!res.ok) throw new Error(`registry answered HTTP ${res.status}`);
  const body: unknown = await res.json();
  const version = typeof body === "object" && body !== null ? (body as { version?: unknown }).version : undefined;
  if (typeof version !== "string" || !parse(version)) throw new Error("registry answer has no valid version");
  return version;
}

/** Run `npm install -g zenarch@latest` and return its exit code (1 when npm cannot start). */
export function npmInstall(stdio: "inherit" | "ignore" = "inherit"): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn("npm", ["install", "-g", "zenarch@latest"], { stdio, shell: process.platform === "win32" });
    child.once("error", () => resolve(1));
    child.once("close", (code) => resolve(code ?? 1));
  });
}

/** Write the rollback line to update.log before an install; returns the rollback command. */
export function logRollback(home: string, current: string, latest: string, at: Date): string {
  const rollback = `npm install -g zenarch@${current}`;
  appendUpdateLog(home, `${at.toISOString()} update ${current} -> ${latest}; rollback: ${rollback}`);
  return rollback;
}
