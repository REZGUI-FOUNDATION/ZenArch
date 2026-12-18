// The install signs of the model gateways that ZenArch can start for the person (docs/local-model.md "Installed but off").
// Two signs per gateway, both fixed places on Windows, read from the product's own installer layout: the program file
// of the desktop app, and the app's data folder. A file is only tested for existing; nothing is run here. Product names
// are data in this one table only (AGENTS.md rule 8). Read on the board's PC 18/12/2026; every row is [TO VERIFY for
// other versions or another install place], so an entry that is not found leaves the tile at "not found".
import { statSync } from "node:fs";
import path from "node:path";

export interface PathSign {
  /** The environment variable that holds the base folder (Windows). No variable, no sign. */
  base: "APPDATA" | "LOCALAPPDATA";
  parts: readonly string[];
  source: string;
}

export interface InstallSign {
  /** The kind of gateway-discovery.ts. */
  kind: string;
  name: string;
  /** The program that starts the app. */
  app: PathSign;
  /** The data folder the app leaves. */
  folder: PathSign;
}

const SEEN = "[TO VERIFY for other versions] seen on the board's PC on 18/12/2026";

/** Only the gateways whose place on this PC was seen are listed; others are not guessed. */
export const INSTALL_SIGNS: readonly InstallSign[] = [
  {
    kind: "omniroute", name: "OmniRoute",
    app: { base: "LOCALAPPDATA", parts: ["Programs", "OmniRoute", "OmniRoute.exe"], source: `the per-user installer of the desktop app, ${SEEN}` },
    folder: { base: "APPDATA", parts: ["omniroute"], source: `its data folder, ${SEEN}` },
  },
  {
    kind: "freellmapi", name: "FreeLLMAPI",
    app: { base: "LOCALAPPDATA", parts: ["Programs", "freellmapi-desktop", "FreeLLMAPI.exe"], source: `the per-user installer of the desktop app, ${SEEN}` },
    folder: { base: "APPDATA", parts: ["FreeLLMAPI"], source: `its data folder (config.json, freeapi.db), ${SEEN}` },
  },
];

export type Env = Readonly<Record<string, string | undefined>>;

function kindOf(p: string, want: "file" | "dir"): boolean {
  try {
    const s = statSync(p);
    return want === "file" ? s.isFile() : s.isDirectory();
  } catch {
    // silent: a place that cannot be looked at is a place that is not there
    return false;
  }
}

const place = (s: PathSign, env: Env): string | undefined => {
  const base = env[s.base];
  return base === undefined || base === "" || !path.isAbsolute(base) ? undefined : path.join(base, ...s.parts);
};

/** What ZenArch sees of one gateway on this PC. `folder` is a label with the variable, never the person's user name. */
export interface Installed {
  kind: string;
  /** The program file is there: ZenArch can start it. */
  app: boolean;
  /** The data folder is there. */
  folder?: string;
}

export function findInstalls(env: Env = process.env, signs: readonly InstallSign[] = INSTALL_SIGNS): Installed[] {
  const out: Installed[] = [];
  for (const s of signs) {
    const app = place(s.app, env);
    const dir = place(s.folder, env);
    const hasApp = app !== undefined && kindOf(app, "file");
    const hasDir = dir !== undefined && kindOf(dir, "dir");
    if (hasApp || hasDir) out.push({ kind: s.kind, app: hasApp, ...(hasDir ? { folder: `%${s.folder.base}%\\${s.folder.parts.join("\\")}` } : {}) });
  }
  return out;
}

/** The program file of one gateway, when it is there. The only place a path to a program is built. */
export function appFileOf(kind: string, env: Env = process.env, signs: readonly InstallSign[] = INSTALL_SIGNS): string | undefined {
  const s = signs.find((x) => x.kind === kind);
  const p = s === undefined ? undefined : place(s.app, env);
  return p !== undefined && kindOf(p, "file") ? p : undefined;
}
