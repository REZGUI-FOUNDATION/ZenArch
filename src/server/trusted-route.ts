// /api/autonomy/trusted (task P4-062, board answer Q4): the folders where an agent session may edit files
// without asking. GET lists them and suggests the folders ZenArch already knows (the new chat folders and the
// folders of the sessions of the last day). POST { op: "add" | "remove", folder, confirm: true } changes one entry.
// The token check ran in http.ts; a write also passes readJsonWrite (same origin, JSON, 16 KiB). Only this
// route saves with the human source; it is not on the phone listener, and the path sits under /api/autonomy,
// so the fixed deny list (D3) refuses an agent that calls it. `hook` says whether the decision hook, which applies the
// list, is written in Claude Code's settings (true or false), or null when that file is not known or cannot be read.
import { homedir } from "node:os";
import path from "node:path";

import { installedGuards } from "../adapters/claude-code/hooks-installed.ts";
import { readTrustedProjects, saveTrustedProjects } from "../core/autonomy-store.ts";
import { folderExists, readFolders } from "../core/launch.ts";
import { isInside, normPath } from "../sensors/risk.mjs";
import { folderProblem } from "../sensors/trusted-folders.mjs";
import type { Route } from "./http.ts";
import { currentSitrep } from "./source.ts";
import { readJsonWrite, reply } from "./write.ts";

export const TRUSTED_PATH = "/api/autonomy/trusted";
const HUMAN = { kind: "human", id: "board" } as const;

export function trustedRoute(home: string, userHome: string = homedir(), settingsFile?: string): Route {
  const places = { home: userHome, data: home };
  const same = (a: string, b: string): boolean => isInside(normPath(a), normPath(b)) && isInside(normPath(b), normPath(a));
  // `works`: the hooks use this entry. A plain name or an entry edited by hand into something unsafe is shown, not used.
  const view = () => {
    const entries = readTrustedProjects(home);
    const seen = [...readFolders(home), ...currentSitrep(home, new Date(), true).sessions.flatMap((s) => s.path ?? [])];
    const known = seen.filter((f, i) => folderProblem(f, places) === undefined && ![...entries, ...seen.slice(0, i)].some((e) => same(e, f)));
    const hook = settingsFile === undefined ? null : installedGuards(settingsFile)?.permission ?? null;
    return { trusted: entries.map((entry) => ({ entry, works: folderProblem(entry, places) === undefined })), known, hook };
  };
  return async (req, res, url) => {
    if (url.pathname !== TRUSTED_PATH) return false;
    if (req.method === "GET" || req.method === "HEAD") {
      try {
        return reply(res, 200, view());
      } catch (e) {
        return reply(res, 500, { error: (e as Error).message });
      }
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const { op, folder, confirm } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    if (confirm !== true) return reply(res, 400, { error: "confirm the change first" });
    if ((op !== "add" && op !== "remove") || typeof folder !== "string") return reply(res, 400, { error: "op must be add or remove, with folder" });
    try {
      const before = readTrustedProjects(home);
      if (op === "remove") {
        if (!before.includes(folder)) return reply(res, 400, { error: "this entry is not in the list" });
        saveTrustedProjects(home, HUMAN, before.filter((e) => e !== folder), new Date(), userHome);
        return reply(res, 200, view());
      }
      // Checked before path.resolve, which would turn a relative path into one inside the server's own folder.
      const problem = folderProblem(folder, places);
      if (problem !== undefined) return reply(res, 400, { error: problem });
      const full = path.resolve(folder);
      if (!folderExists(full)) return reply(res, 400, { error: "there is no such folder on this computer" });
      if (before.some((e) => same(e, full))) return reply(res, 400, { error: "this folder is already in the list" });
      saveTrustedProjects(home, HUMAN, [...before, full], new Date(), userHome);
      return reply(res, 200, view());
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
  };
}
