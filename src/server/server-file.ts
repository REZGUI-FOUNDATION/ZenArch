// One-step open (#166): a stable sign-in token and a "server is running" file in the data home,
// so `zenarch` opens the running cockpit already signed in instead of failing on a busy port.
// Both files are the user's own, like any CLI credential; deleting auth-token signs every browser out.
import { randomBytes } from "node:crypto";
import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { BIND_HOST, DEFAULT_PORT } from "./http.ts";
import { TOKEN_HEADER } from "./guard.ts";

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
    // Windows: the home folder's own permissions protect it.
  }
}

/** The stable token in <home>/auth-token, created once. */
export function stableToken(home: string): string {
  const file = path.join(home, TOKEN_FILE);
  try {
    const t = readFileSync(file, "utf8").trim();
    if (TOKEN_RE.test(t)) return t;
  } catch {
    // Missing: create it below.
  }
  const t = randomBytes(32).toString("base64url");
  writePrivate(file, `${t}\n`);
  return t;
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
    // Missing or broken: no running server known.
  }
  return undefined;
}

export function startUrlFor(port: number, token: string): string {
  return `http://${BIND_HOST}:${port}/?token=${token}`;
}

/** The running ZenArch named by server.json, if it answers with its token; else undefined. */
export async function findRunning(home: string, fetchImpl: typeof fetch = fetch): Promise<ServerInfo | undefined> {
  const info = readServerFile(home);
  if (info === undefined) return undefined;
  try {
    const res = await fetchImpl(`http://${BIND_HOST}:${info.port}/api/sitrep`, { headers: { [TOKEN_HEADER]: info.token }, signal: AbortSignal.timeout(1500) });
    await res.body?.cancel();
    return res.ok ? info : undefined;
  } catch {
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
