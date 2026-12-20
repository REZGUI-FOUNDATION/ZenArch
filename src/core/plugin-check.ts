// The plugin check report (task P4-018, design docs/design/P4-002-plugin-check.md). Read only, no network.
// One line per item, each pass, warn or fail: the manifest, the tree hash against the lock, pinned
// dependency versions, install scripts, the license, secrets in text files, and the declared permissions.
// A report with any "fail" line must not be accepted or loaded. License (board 15/12/2026, Q2): a missing
// license fails; one outside the usual permissive list is a warning, so the choice stays the user's.

import { readFileSync } from "node:fs";
import path from "node:path";

import { parseManifest } from "./manifest.ts";
import { treeHash } from "./plugin-tree.ts";
import { redact } from "../sensors/secrets.mjs";

export type CheckResult = "pass" | "warn" | "fail";
export interface CheckLine { item: string; result: CheckResult; detail: string }
export interface CheckReport { name?: string; version?: string; treeHash?: string; license?: string; lines: CheckLine[]; ok: boolean }

/** An exact version: 1.2.3 with an optional pre-release and build part. No range, tag, git or URL. */
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const INSTALL_SCRIPTS = ["preinstall", "install", "postinstall", "prepare"];
const MAX_SCAN = 1024 * 1024;
/** SPDX ids that pass without a warning (board 15/12/2026, Q2). */
export const USUAL_LICENSES: readonly string[] = ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD"];

/** Dependencies whose version is not exact, as "name@spec". Pure. */
export function unpinned(pkg: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const field of ["dependencies", "optionalDependencies"]) {
    const deps = pkg[field];
    if (typeof deps !== "object" || deps === null) continue;
    for (const [name, spec] of Object.entries(deps)) if (typeof spec !== "string" || !EXACT.test(spec)) out.push(`${name}@${String(spec)}`);
  }
  return out.sort();
}

/** Install-time scripts the package declares. Pure. */
export function installScripts(pkg: Record<string, unknown>): string[] {
  const scripts = pkg["scripts"];
  if (typeof scripts !== "object" || scripts === null) return [];
  return INSTALL_SCRIPTS.filter((name) => Object.hasOwn(scripts, name));
}

// Files with a secret, with the kinds found; never the secret itself. Binary and large files are skipped.
function secretFiles(dir: string, files: string[]): string[] {
  const hits: string[] = [];
  for (const rel of files) {
    const data = readFileSync(path.join(dir, ...rel.split("/")));
    if (data.length > MAX_SCAN || data.subarray(0, 8192).includes(0)) continue;
    const kinds = Object.keys(redact(data.toString("utf8")).found);
    if (kinds.length > 0) hits.push(`${rel} (${kinds.sort().join(", ")})`);
  }
  return hits;
}

/** Check a plugin folder. `lockedHash` is the tree hash the user accepted, if any. */
export function checkPlugin(dir: string, lockedHash?: string): CheckReport {
  const lines: CheckLine[] = [];
  const add = (item: string, result: CheckResult, detail: string) => void lines.push({ item, result, detail });
  const report: CheckReport = { lines, ok: false };
  let pkg: Record<string, unknown> = {};
  try {
    pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as Record<string, unknown>;
    const manifest = parseManifest(pkg["zenarch"]);
    report.name = manifest.name;
    report.version = manifest.version;
    add("manifest", "pass", `${manifest.name} ${manifest.version}, kind ${manifest.kind}`);
    const p = manifest.permissions;
    const listed = [...p.fs.map((x) => `fs ${x}`), ...p.net.map((x) => `net ${x}`), ...p.exec.map((x) => `exec ${x}`), ...p.actions.map((x) => `action ${x}`)];
    add("permissions", p.exec.length > 0 ? "warn" : "pass", listed.length > 0 ? listed.join("; ") : "none declared");
  } catch (error) {
    add("manifest", "fail", (error as Error).message);
  }
  let files: string[] = [];
  try {
    const tree = treeHash(dir);
    report.treeHash = tree.hash;
    files = tree.files.map((f) => f.path);
    if (lockedHash === undefined) add("tree", "warn", `not accepted yet (${tree.hash.slice(0, 12)})`);
    else if (lockedHash === tree.hash) add("tree", "pass", `same as the lock (${tree.hash.slice(0, 12)})`);
    else add("tree", "fail", `changed since it was accepted (${lockedHash.slice(0, 12)} -> ${tree.hash.slice(0, 12)})`);
  } catch (error) {
    add("tree", "fail", (error as Error).message);
  }
  const loose = unpinned(pkg);
  add("pins", loose.length > 0 ? "fail" : "pass", loose.length > 0 ? `not exact: ${loose.join(", ")}` : "every dependency is an exact version");
  const scripts = installScripts(pkg);
  add("install scripts", scripts.length > 0 ? "fail" : "pass", scripts.length > 0 ? `refused: ${scripts.join(", ")}` : "none");
  const license = typeof pkg["license"] === "string" ? pkg["license"].trim() : "";
  if (license !== "") report.license = license; // the whole SPDX expression, for the lock (#793)
  if (license === "") add("license", "fail", "missing");
  else if (USUAL_LICENSES.includes(license)) add("license", "pass", license);
  else add("license", "warn", `${license} is outside the usual list (${USUAL_LICENSES.join(", ")}); read it before you accept`);
  const secrets = secretFiles(dir, files);
  add("secrets", secrets.length > 0 ? "fail" : "pass", secrets.length > 0 ? `found in ${secrets.join("; ")}` : "none found");
  report.ok = lines.every((l) => l.result !== "fail");
  return report;
}
