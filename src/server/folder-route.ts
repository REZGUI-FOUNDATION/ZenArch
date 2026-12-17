// POST /api/chat/open-folder (#142): open a chat session's working folder in the OS file manager.
// The body names a session, never a path: the folder is the cwd its live link.json reports, so only
// known session folders can be opened. The opener runs without a shell. Token, Host and Origin checks
// ran in http.ts; readJsonWrite adds the same-origin, JSON and size checks. Every open is audited.
import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import path from "node:path";
import { AuditLog } from "../core/audit.ts";
import { isLive, isValidSessionId, readLink } from "../core/chat.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const OPEN_FOLDER_PATH = "/api/chat/open-folder";

export type Opener = (dir: string) => void;

/** The file manager command for this platform: explorer, open or xdg-open, with the folder as one argument. */
export function openerCommand(platform: NodeJS.Platform, dir: string): [string, string[]] {
  if (platform === "win32") return ["explorer.exe", [dir]];
  if (platform === "darwin") return ["open", [dir]];
  return ["xdg-open", [dir]];
}

export const openFolder: Opener = (dir) => {
  const [cmd, args] = openerCommand(process.platform, dir);
  const child = spawn(cmd, args, { stdio: "ignore", detached: true, shell: false });
  child.on("error", () => undefined);
  child.unref();
};

/** The live session's folder when it is an absolute path to an existing directory, else undefined. */
export function sessionFolder(home: string, session: string): string | undefined {
  if (!isLive(home, session)) return undefined;
  const cwd = readLink(home, session)?.cwd;
  if (typeof cwd !== "string" || !path.isAbsolute(cwd)) return undefined;
  try {
    return statSync(cwd).isDirectory() ? cwd : undefined;
  } catch {
    // silent: a folder that cannot be read is not a folder to open
    return undefined;
  }
}

export function folderRoute(home: string, open: Opener = openFolder): Route {
  let audit: AuditLog | undefined;
  return async (req, res, url) => {
    if (url.pathname !== OPEN_FOLDER_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const session = (typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {})["session"];
    if (!isValidSessionId(session)) return reply(res, 400, { error: "invalid session" });
    const dir = sessionFolder(home, session);
    if (dir === undefined) return reply(res, 404, { error: "no known folder for this session" });
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action: "chat.open-folder", target: session, detail: {} });
    try {
      open(dir);
    } catch {
      return reply(res, 500, { error: "the file manager could not be started" });
    }
    return reply(res, 200, { ok: true });
  };
}
