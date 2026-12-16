// Trusted folders for real agent sessions (P4-062, board answer Q4). A trusted project is an absolute folder
// path in `trustedProjects` of control/autonomy.json, compared with the session's folder. A bare name never
// matches here: any clone with the same folder name would be trusted. Trust loosens one default of the policy
// engine (an L1 edit inside the session's folder) and nothing else. Pure, zero dependencies: the hooks, the
// store and the route share it. Every doubt means "not trusted", and then the action asks.
import { isInside, normPath } from "./risk.mjs";

const MAX_FOLDER = 1000;
const DRIVE = /^[a-z]:[\\/]/i;
// Control characters, outer spaces and outer quotes: normPath trims some of them, which would name another folder.
const ODD = /[\x00-\x1f\x7f]|^[\s"']|[\s"']$/;

/** The folder in normPath form, or undefined when it is not one plain absolute folder path (a network path is not). */
function plainFolder(p) {
  if (typeof p !== "string" || p.length > MAX_FOLDER || ODD.test(p)) return undefined;
  // Outside Windows a backslash is part of a name, so it is never read as a separator.
  if (!DRIVE.test(p) && (!/^\/(?!\/)/.test(p) || p.includes("\\"))) return undefined;
  return normPath(p);
}

/** Why a folder cannot be trusted, in plain words, or undefined when it can. `home`: the user's home; `data`: the ZenArch home. */
export function folderProblem(folder, { home, data }) {
  const f = plainFolder(folder);
  if (f === undefined) return "give the full path of one folder (a name or a network path is not enough)";
  if (/^([a-z]:)?\/$/i.test(f)) return "a whole drive cannot be trusted";
  if (isInside(normPath(home), f)) return "the home folder, or a folder that holds it, cannot be trusted";
  const own = [normPath(data), normPath(`${home}/.claude`)];
  if (own.some((d) => isInside(f, d) || isInside(d, f))) return "the folders of ZenArch and of the agent tool's settings cannot be trusted";
  return undefined;
}

/** True when the session's folder is a trusted folder or inside one. Entries that folderProblem refuses are skipped. */
export function isTrustedFolder(trusted, cwd, places) {
  const here = plainFolder(cwd);
  return here !== undefined && trusted.some((t) => folderProblem(t, places) === undefined && isInside(here, normPath(t)));
}

/** The engine's `trusted` for one hook payload. Never in plan mode: there the human asked for no change at all. */
export function sessionTrusted(trusted, payload, places) {
  return payload.permission_mode !== "plan" && isTrustedFolder(trusted, payload.cwd, places);
}
