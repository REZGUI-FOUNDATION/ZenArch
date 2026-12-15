// The tree hash of a plugin folder (task P4-017, design docs/design/P4-002-plugin-check.md).
// Every file under the folder, sorted by its path with "/" separators, is hashed with sha256; the tree
// hash is the sha256 of the lines "<path>\0<file hash>\n". Only `.git/` is skipped. A symbolic link
// (or a Windows junction) anywhere in the tree is refused, never followed: it could point outside.

import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Thrown when a plugin folder holds something the hash refuses (a link, a special file). */
export class PluginTreeError extends Error {
  override name = "PluginTreeError";
}

export interface TreeHash {
  /** sha256 of the sorted file list with each file's hash, 64 lowercase hex characters. */
  hash: string;
  /** Each file's path (with "/") and sha256, sorted by path. */
  files: { path: string; sha256: string }[];
}

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

function walk(root: string, rel: string, out: string[]): void {
  for (const name of readdirSync(path.join(root, rel))) {
    const childRel = rel === "" ? name : `${rel}/${name}`;
    if (childRel === ".git") continue;
    const stat = lstatSync(path.join(root, childRel));
    if (stat.isSymbolicLink()) throw new PluginTreeError(`link refused: ${childRel}`);
    if (stat.isDirectory()) walk(root, childRel, out);
    else if (stat.isFile()) out.push(childRel);
    else throw new PluginTreeError(`not a file or folder: ${childRel}`);
  }
}

/** Hash every file under `dir`. Reads only; throws PluginTreeError on a link or a special file. */
export function treeHash(dir: string): TreeHash {
  const root = path.resolve(dir);
  if (lstatSync(root).isSymbolicLink()) throw new PluginTreeError("the plugin folder itself is a link");
  const paths: string[] = [];
  walk(root, "", paths);
  paths.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const files = paths.map((p) => ({ path: p, sha256: sha256(readFileSync(path.join(root, ...p.split("/")))) }));
  return { hash: sha256(files.map((f) => `${f.path}\0${f.sha256}\n`).join("")), files };
}
