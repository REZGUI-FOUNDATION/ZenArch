// One-step open (#166): a stable sign-in token and a "server is running" file in the data home,
// so `zenarch` opens the running cockpit already signed in instead of failing on a busy port.
// Both files are the user's own, like any CLI credential; deleting auth-token signs every browser out.
import { randomBytes } from "node:crypto";
import { chmodSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { BIND_HOST, DEFAULT_PORT, SAFE_HEADER, TOKEN_HEADER } from "./guard.ts";
import { replaceFile } from "../sensors/replace-file.mjs";

export const TOKEN_FILE = "auth-token";
export const SERVER_FILE = "server.json";
const TOKEN_RE = /^[\w-]{32,}$/;

export interface ServerInfo {
  pid: number;
  port: number;
  token: string;
  version: string;
}

function writePrivate(file: string, text: string): void {
  writeFileSync(file, text, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(file, 0o600);
  } catch {
    // silent: windows: the home folder's own permissions protect it.
  }
}

/** The stable token in <home>/auth-token, created once. */
export function stableToken(home: string): string {
  const file = path.join(home, TOKEN_FILE);
  try {
    const t = readFileSync(file, "utf8").trim();
    if (TOKEN_RE.test(t)) return t;
  } catch {
    // silent: missing: create it below.
  }
  const t = randomBytes(32).toString("base64url");
  writePrivate(file, `${t}\n`);
  return t;
}

/** The token in <home>/auth-token, or undefined when the file is missing or damaged. */
export function readTokenFile(home: string): string | undefined {
  try {
    const t = readFileSync(path.join(home, TOKEN_FILE), "utf8").trim();
    return TOKEN_RE.test(t) ? t : undefined;
  } catch {
    // silent: no readable token file: the caller makes a new token
    return undefined;
  }
}

/**
 * A new server token (P2-121, #333): written to auth-token with a rename, and to server.json when it exists, so
 * `zenarch` opens the running cockpit signed in. The running server reads the file for each request, so every
 * old cookie is refused at once. Returns whether a server.json was updated.
 */
export function rotateToken(home: string): { updatedServerFile: boolean } {
  const t = randomBytes(32).toString("base64url");
  const file = path.join(home, TOKEN_FILE);
  writePrivate(`${file}.tmp`, `${t}\n`);
  replaceFile(`${file}.tmp`, file);
  const info = readServerFile(home);
  if (info !== undefined) writeServerFile(home, { ...info, token: t });
  return { updatedServerFile: info !== undefined };
}

/** The running server token source: the file when it is valid (checked when it changes), else the last good token (first the start token). */
export function liveTokenReader(home: string, start: string): () => string {
  let stamp = "";
  let cached = start;
  return () => {
    try {
      const s = statSync(path.join(home, TOKEN_FILE));
      const now = `${s.mtimeMs}:${s.size}`;
      if (now !== stamp) {
        stamp = now;
        cached = readTokenFile(home) ?? cached; // a damaged file never brings an older token back
      }
    } catch {
      // silent: no file: the start token stands
    }
    return cached;
  };
}

export function writeServerFile(home: string, info: ServerInfo): void {
  writePrivate(path.join(home, SERVER_FILE), `${JSON.stringify(info)}\n`);
}

/** Removes server.json only if it still names this process. */
export function removeServerFile(home: string, pid: number): void {
  const info = readServerFile(home);
  if (info?.pid === pid) rmSync(path.join(home, SERVER_FILE), { force: true });
}

export function readServerFile(home: string): ServerInfo | undefined {
  try {
    const v = JSON.parse(readFileSync(path.join(home, SERVER_FILE), "utf8")) as Partial<ServerInfo>;
    if (Number.isInteger(v.pid) && Number.isInteger(v.port) && typeof v.token === "string" && TOKEN_RE.test(v.token)) {
      return { pid: v.pid!, port: v.port!, token: v.token, version: typeof v.version === "string" ? v.version : "" };
    }
  } catch {
    // silent: missing or broken: no running server known.
  }
  return undefined;
}

export function startUrlFor(port: number, token: string): string {
  return `http://${BIND_HOST}:${port}/?token=${token}`;
}

/**
 * The running ZenArch named by server.json, if it answers with its token; else undefined. It asks for the page, which
 * costs nothing, never for the report: with a long history on a slow PC the report takes seconds, and a server taken
 * for dead got a second one beside it.
 */
export async function findRunning(home: string, fetchImpl: typeof fetch = fetch): Promise<ServerInfo | undefined> {
  const info = readServerFile(home);
  if (info === undefined) return undefined;
  try {
    const res = await fetchImpl(`http://${BIND_HOST}:${info.port}/`, { headers: { [TOKEN_HEADER]: info.token }, signal: AbortSignal.timeout(5000) });
    await res.body?.cancel();
    return res.ok || res.headers.has(SAFE_HEADER) ? info : undefined; // the safe page (P6-094) is ZenArch too: open it
  } catch {
    // silent: a server that does not answer is not running: the caller starts one or says so
    return undefined;
  }
}

/** Ports to try when none was asked for: 3700, then the next 19. */
export function candidatePorts(): number[] {
  return Array.from({ length: 20 }, (_, i) => DEFAULT_PORT + i);
}

/** True when 127.0.0.1:<port> can be bound now (checked before any plugin starts). */
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, BIND_HOST, () => probe.close(() => resolve(true)));
  });
}
