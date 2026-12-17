// The git branch of a session's working folder (P1-036), for the footer under the chat box. Read only:
// a few small file reads, no git process and no network. The folder's own .git, or the nearest one above it,
// gives HEAD; a .git file (a worktree or a submodule) points to the real git folder with "gitdir: <path>".
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

const MAX_LEVELS = 64;
const MAX_NAME = 255;
const CONTROL = /[\u0000-\u001f\u007f]/;

function read(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    // silent: no readable .git file: no branch is shown
    return undefined;
  }
}

/** The git folder for `dir`: its .git folder, the target of its .git file, or undefined. */
function gitDirOf(dir: string): string | undefined {
  const dotGit = path.join(dir, ".git");
  let isDir: boolean;
  try {
    isDir = statSync(dotGit).isDirectory();
  } catch {
    // silent: no .git here: no branch is shown
    return undefined;
  }
  if (isDir) return dotGit;
  const target = /^gitdir:\s*(.+?)\s*$/m.exec(read(dotGit) ?? "")?.[1];
  return target === undefined ? undefined : path.resolve(dir, target);
}

/**
 * The branch checked out in `dir` or the nearest folder above it: the name after refs/heads/, or the first
 * 7 characters of the commit when HEAD is detached. Undefined when `dir` is not absolute, not in a git
 * repository, or HEAD cannot be read or looks wrong.
 */
export function readBranch(dir: string): string | undefined {
  if (!path.isAbsolute(dir)) return undefined;
  let at = path.resolve(dir);
  for (let i = 0; i < MAX_LEVELS; i++) {
    const git = gitDirOf(at);
    if (git !== undefined) return branchFromHead(read(path.join(git, "HEAD")));
    const up = path.dirname(at);
    if (up === at) return undefined;
    at = up;
  }
  return undefined;
}

/** The branch name from the text of a HEAD file. Exported for tests. */
export function branchFromHead(text: string | undefined): string | undefined {
  const head = text?.trim();
  if (head === undefined || head === "") return undefined;
  if (/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(head)) return head.slice(0, 7);
  const ref = /^ref:\s*(\S+)$/.exec(head)?.[1];
  if (ref === undefined) return undefined;
  const name = ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref;
  return name === "" || name.length > MAX_NAME || CONTROL.test(name) ? undefined : name;
}
