// Node permission flags for a plugin that runs in its own process (task P4-010, design docs/design/P4-001-plugin-isolation.md).
// Pure: a manifest and three paths in, the execArgv list out. Nothing is read from disk here.
// Grants: read the plugin folder, the child shim and the plugin's data folder; write only the data folder.
// A manifest `fs` entry is enforced only in one of two forms; other entries are shown to the user and grant nothing:
//   "read:<absolute path>"   read one more place (a leading "~/" means the user's home)
//   "write:<relative path>"  write one sub-folder of the data folder; it may not leave it
// Child processes are allowed only when the manifest lists `exec` entries. Addons, WASI and workers are never allowed.
// Network: Node 24's permission model does not restrict it [TO VERIFY for later Node lines]; `net` stays declared only.

import path from "node:path";

import type { Manifest } from "./manifest.ts";

export interface IsolationPaths {
  /** The plugin folder (its package.json and code). */
  pluginDir: string;
  /** The plugin's own data folder, for example <home>/plugins-data/<name>. */
  dataDir: string;
  /** The child shim file the host starts. */
  shim: string;
  /** The user's home directory, for "read:~/..." entries. */
  userHome: string;
}

/** Thrown when a manifest `fs` entry would grant more than the rules allow. */
export class IsolationError extends Error {
  override name = "IsolationError";
}

function inside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  // `..` or `../x` leaves the root; a name such as `..cache` inside it does not (as #785).
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function readPath(spec: string, userHome: string): string {
  const expanded = spec.startsWith("~/") ? path.join(userHome, spec.slice(2)) : spec;
  if (!path.isAbsolute(expanded)) throw new IsolationError(`read path must be absolute or start with ~/: "${spec}"`);
  return path.resolve(expanded);
}

function writePath(spec: string, dataDir: string): string {
  if (spec === "" || path.isAbsolute(spec) || /^[A-Za-z]:/.test(spec)) throw new IsolationError(`write path must be relative to the data folder: "${spec}"`);
  const target = path.resolve(dataDir, spec);
  if (!inside(dataDir, target)) throw new IsolationError(`write path leaves the data folder: "${spec}"`);
  return target;
}

/** The fs grants a manifest asks for, split into read and write lists. Free-text entries are ignored. */
export function fsGrants(manifest: Manifest, paths: IsolationPaths): { read: string[]; write: string[] } {
  const read: string[] = [];
  const write: string[] = [];
  for (const entry of manifest.permissions.fs) {
    if (entry.startsWith("read:")) read.push(readPath(entry.slice(5), paths.userHome));
    else if (entry.startsWith("write:")) write.push(writePath(entry.slice(6), path.resolve(paths.dataDir)));
  }
  return { read, write };
}

/** The execArgv for the plugin's child process. Each path gets its own flag; duplicates are dropped. */
export function isolationFlags(manifest: Manifest, paths: IsolationPaths): string[] {
  const dataDir = path.resolve(paths.dataDir);
  const grants = fsGrants(manifest, paths);
  const reads = new Set([path.resolve(paths.pluginDir), path.resolve(paths.shim), dataDir, ...grants.read]);
  const writes = new Set([dataDir, ...grants.write]);
  const flags = ["--permission"];
  for (const p of reads) flags.push(`--allow-fs-read=${p}`);
  for (const p of writes) flags.push(`--allow-fs-write=${p}`);
  if (manifest.permissions.exec.length > 0) flags.push("--allow-child-process");
  return flags;
}
