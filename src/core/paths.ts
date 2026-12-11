// Where ZenArch keeps its data, and how a path is kept inside that place.
// The data root is ~/.zenarch, or the absolute path in ZENARCH_HOME.
// Every file ZenArch reads or writes under the root goes through resolveInside(),
// which refuses paths that leave the root, also through a symlink or a Windows junction.

import { lstatSync, mkdirSync, readlinkSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** The environment variable that moves the data root. */
export const HOME_ENV = "ZENARCH_HOME";

/** The folder name used under the user's home directory when ZENARCH_HOME is not set. */
export const DEFAULT_DIR_NAME = ".zenarch";

/** Thrown when a path would leave the data root, or is not allowed as a sub-path. */
export class PathOutsideRootError extends Error {
  override name = "PathOutsideRootError";
}

export interface HomeOptions {
  /** Environment to read ZENARCH_HOME from. Defaults to process.env. */
  env?: Readonly<Record<string, string | undefined>>;
  /** The user's home directory. Defaults to os.homedir(). */
  userHome?: string;
}

/**
 * The absolute path of the data root. It is not created here; see ensureHome().
 * ZENARCH_HOME must be fully qualified: a relative value would depend on the current folder,
 * and on Windows "\\data" (no drive) would depend on the current drive.
 */
export function zenarchHome(options: HomeOptions = {}): string {
  const env = options.env ?? process.env;
  const fromEnv = env[HOME_ENV]?.trim();
  if (fromEnv) {
    if (!isFullyQualified(fromEnv)) {
      throw new Error(`${HOME_ENV} must be an absolute path with its drive, got "${fromEnv}"`);
    }
    return path.resolve(fromEnv);
  }
  return path.join(options.userHome ?? homedir(), DEFAULT_DIR_NAME);
}

/** Create the data root if it is missing (owner-only on POSIX) and return its real path. */
export function ensureHome(home: string = zenarchHome()): string {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  return realpathSync.native(home);
}

/**
 * Join a relative sub-path to the root and return the absolute result.
 * Refuses: absolute or drive-relative sub-paths, ".." that climbs out of the root,
 * and any existing part of the path that is a link to somewhere outside the root.
 * The check is made now; a link created later is caught by the next call.
 */
export function resolveInside(root: string, subPath: string): string {
  if (subPath.includes("\0")) {
    throw new PathOutsideRootError("path contains a NUL byte");
  }
  if (path.isAbsolute(subPath) || hasDriveOrUncPrefix(subPath)) {
    throw new PathOutsideRootError(`"${subPath}" must be relative to the data root`);
  }
  const absRoot = path.resolve(root);
  const target = path.resolve(absRoot, subPath);
  if (!isWithin(absRoot, target)) {
    throw new PathOutsideRootError(`"${subPath}" climbs out of the data root`);
  }
  const realRoot = realPathOfDeepest(absRoot);
  const realTarget = realPathOfDeepest(target);
  if (!isWithin(realRoot, realTarget)) {
    throw new PathOutsideRootError(`"${subPath}" points outside the data root through a link`);
  }
  return target;
}

/** True when child is parent itself or below it. Case-insensitive on Windows. */
export function isWithin(parent: string, child: string): boolean {
  const rel = path.relative(foldCase(parent), foldCase(child));
  if (rel === "") return true;
  const climbs = rel === ".." || rel.startsWith(`..${path.sep}`);
  return !climbs && !path.isAbsolute(rel);
}

// On Windows only "C:\\..." and "\\\\server\\share" are absolute on every drive.
function isFullyQualified(p: string): boolean {
  if (process.platform !== "win32") return path.isAbsolute(p);
  return /^[a-zA-Z]:[\\/]/.test(p) || /^[\\/]{2}[^\\/]/.test(p);
}

// Paths such as "C:foo" (drive-relative) or "\\server\share" are never relative to our root.
function hasDriveOrUncPrefix(p: string): boolean {
  return /^[a-zA-Z]:/.test(p) || p.startsWith("\\\\") || p.startsWith("//");
}

function foldCase(p: string): string {
  return process.platform === "win32" ? p.toLowerCase() : p;
}

// The real path of the deepest part that exists, with the missing tail added back.
// The missing tail cannot hold a link, because it does not exist yet.
// A dangling link (it exists, its target does not) is followed, never dropped.
function realPathOfDeepest(p: string, depth = 0): string {
  if (depth > 40) throw new PathOutsideRootError("too many levels of links");
  const missing: string[] = [];
  let current = p;
  for (;;) {
    try {
      return path.join(realpathSync.native(current), ...missing.reverse());
    } catch (error) {
      if (!isMissing(error)) throw error;
      if (isLink(current)) {
        const target = path.resolve(path.dirname(current), readlinkSync(current));
        return path.join(realPathOfDeepest(target, depth + 1), ...missing.reverse());
      }
      const parent = path.dirname(current);
      if (parent === current) return p;
      missing.push(path.basename(current));
      current = parent;
    }
  }
}

function isLink(p: string): boolean {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function isMissing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}
