// One guardian per data home, and the way to stop it (P6-093). The guardian listens on a local pipe (a named pipe on
// Windows, a socket file in the data home elsewhere): no network, and the system frees it the moment the guardian
// ends, so a dead guardian never blocks the next one and no process number is ever trusted from a file.
// To stop it, a caller proves it can read the data home: it answers the guardian's random number with an HMAC made
// from the server token. The token itself never crosses the pipe.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { connect, createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const MAX_LINE = 512;
/** A socket path over about 100 bytes is refused by macOS and Linux. */
const MAX_SOCKET = 100;
const TAKEOVER_STALE_MS = 10_000;

/** Where the guardian of this data home listens. */
export function pipePath(home: string, platform: NodeJS.Platform = process.platform): string {
  let real = path.resolve(home);
  try {
    real = realpathSync.native(real); // a short name or a link must not give a second guardian
  } catch {
    // silent: no data home yet.
  }
  const id = createHash("sha256").update(platform === "win32" ? real.toLowerCase() : real).digest("hex").slice(0, 32);
  if (platform === "win32") return `\\\\.\\pipe\\zenarch-guardian-${id}`;
  const own = path.join(real, "guardian.sock");
  return Buffer.byteLength(own) <= MAX_SOCKET ? own : path.join(tmpdir(), `zenarch-${id.slice(0, 16)}.sock`);
}

const proof = (key: string, nonce: string): string => createHmac("sha256", key).update(`zenarch guardian stop ${nonce}`).digest("hex");

function sameText(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The first line a socket sends, or undefined when it ends, fails or says too much. */
function firstLine(socket: Socket, ms: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    let text = "";
    const done = (line?: string): void => {
      clearTimeout(timer);
      socket.removeAllListeners("data");
      resolve(line);
    };
    const timer = setTimeout(() => done(), ms);
    socket.on("data", (chunk: Buffer) => {
      text += chunk.toString("utf8");
      const end = text.indexOf("\n");
      if (end >= 0) done(text.slice(0, end));
      else if (text.length > MAX_LINE) done();
    });
    socket.once("close", () => done());
  });
}

export interface GuardianLock {
  release(): Promise<void>;
}

export interface LockOptions {
  /** The current server token; undefined refuses every stop. */
  key(): string | undefined;
  /** The process number of the server, told to a caller that must end both. */
  child(): number | undefined;
  /** Stop the server; the caller hears the end when the pipe closes. */
  stop(): void;
}

function listen(server: Server, where: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const failed = (e: NodeJS.ErrnoException): void => (e.code === "EADDRINUSE" ? resolve(false) : reject(e));
    server.once("error", failed);
    server.listen(where, () => {
      server.removeListener("error", failed);
      server.on("error", () => undefined);
      resolve(true);
    });
  });
}

/** Become the guardian of this data home, or undefined when one is already there. */
export async function takeGuardianLock(home: string, options: LockOptions): Promise<GuardianLock | undefined> {
  const where = pipePath(home);
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    const nonce = randomBytes(16).toString("hex");
    socket.write(`${JSON.stringify({ pid: process.pid, child: options.child() ?? null, nonce })}\n`);
    void firstLine(socket, 5000).then((answer) => {
      const key = options.key();
      if (answer === undefined || key === undefined || !sameText(answer, proof(key, nonce))) return void socket.end();
      socket.write("ok\n");
      options.stop();
    });
  });
  let mine = await listen(server, where);
  if (!mine && process.platform !== "win32") mine = await takeOver(server, where);
  if (!mine) return undefined;
  server.unref();
  return {
    release: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        for (const s of sockets) s.destroy();
      }),
  };
}

/** A socket file whose guardian was killed stays on the disk: nobody answers on it. One process at a time may replace it. */
async function takeOver(server: Server, where: string): Promise<boolean> {
  const guard = `${where}.takeover`;
  try {
    if (Date.now() - statSync(guard).mtimeMs > TAKEOVER_STALE_MS) rmSync(guard, { force: true });
  } catch {
    // silent: nobody is replacing it.
  }
  try {
    writeFileSync(guard, "", { flag: "wx", mode: 0o600 });
  } catch {
    return false;
  }
  try {
    const live = await open(where);
    if (live !== undefined) {
      live.destroy();
      return false;
    }
    rmSync(where, { force: true });
    return await listen(server, where);
  } finally {
    rmSync(guard, { force: true });
  }
}

function open(where: string): Promise<Socket | undefined> {
  return new Promise((resolve) => {
    const socket = connect(where);
    socket.once("connect", () => resolve(socket));
    socket.once("error", () => resolve(undefined));
  });
}

/** True when a guardian holds this data home now. */
export async function guardianAlive(home: string): Promise<boolean> {
  const socket = await open(pipePath(home));
  socket?.destroy();
  return socket !== undefined;
}

/** "none": no guardian here. "stopped": it ended, and its server with it. Otherwise the two processes that did not answer in time. */
export type StopAnswer = "none" | "stopped" | { pid: number; child: number | undefined };

export async function stopGuardian(home: string, key: string | undefined, waitMs = 10_000): Promise<StopAnswer> {
  const socket = await open(pipePath(home));
  if (socket === undefined) return "none";
  const closed = new Promise<true>((resolve) => socket.once("close", () => resolve(true)));
  socket.on("error", () => undefined);
  try {
    const hello = JSON.parse((await firstLine(socket, waitMs)) ?? "{}") as { pid?: unknown; child?: unknown; nonce?: unknown };
    if (!Number.isInteger(hello.pid) || typeof hello.nonce !== "string") throw new Error("the guardian does not answer");
    const rest = { pid: hello.pid as number, child: Number.isInteger(hello.child) ? (hello.child as number) : undefined };
    if (key === undefined) return rest;
    socket.write(`${proof(key, hello.nonce)}\n`);
    if ((await firstLine(socket, waitMs)) !== "ok") return rest;
    socket.resume(); // or the end of the pipe is never seen
    const ended = await Promise.race([closed, new Promise<false>((resolve) => setTimeout(() => resolve(false), waitMs).unref())]);
    return ended ? "stopped" : rest;
  } finally {
    socket.destroy();
  }
}
