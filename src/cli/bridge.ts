// zenarch bridge -- <command> [args...] (task P5-014, design docs/design/P5-003-bridges-connect.md).
// Runs a tool and passes all its output through unchanged. Only lines that are bridge events (format v1,
// written by the tool on purpose) go to the running ZenArch, through /connect/events with the tool's own
// connection token from ZENARCH_CONNECTION. Other output is never kept or sent (rule 13). If ZenArch is
// not reachable, the tool keeps running: one warning on stderr, never a stop. Loopback only.
import { spawn } from "node:child_process";
import { StringDecoder } from "node:string_decoder";

import { parseBridgeEvent } from "../core/bridge-event.ts";
import { zenarchHome } from "../core/paths.ts";
import { CONNECT_EVENTS, CONNECTION_HEADER } from "../server/connect-route.ts";
import { readServerFile } from "../server/server-file.ts";
import type { Io } from "./main.ts";

const MAX_LINE = 8192;
const USAGE = "Usage: ZENARCH_CONNECTION=<token> zenarch bridge -- <command> [args...]";

/** Feed raw output; each complete line that is a valid event is handed to `send` (its JSON text). */
export function lineForwarder(send: (eventJson: string) => void): { feed(chunk: Buffer | string): void; end(): void } {
  const decoder = new StringDecoder("utf8");
  let rest = "";
  const line = (text: string): void => {
    const t = text.replace(/\r$/, "").trim();
    if (t.startsWith("{") && t.length <= MAX_LINE && parseBridgeEvent(t).ok) send(t);
  };
  return {
    feed(chunk) {
      rest += typeof chunk === "string" ? chunk : decoder.write(chunk);
      const parts = rest.split("\n");
      rest = parts.pop() ?? "";
      if (rest.length > MAX_LINE) rest = ""; // a line this long is never an event: drop it, keep nothing
      for (const p of parts) line(p);
    },
    end() {
      rest += decoder.end();
      if (rest !== "") line(rest);
      rest = "";
    },
  };
}

export async function runBridge(args: string[], io: Io, env: NodeJS.ProcessEnv = process.env, write: (chunk: Buffer) => void = (c) => process.stdout.write(c)): Promise<number> {
  const dash = args.indexOf("--");
  const cmd = dash === -1 ? [] : args.slice(dash + 1);
  const token = env["ZENARCH_CONNECTION"];
  if (cmd.length === 0 || token === undefined || !/^[0-9a-f]{64}$/.test(token)) {
    io.err(USAGE);
    return 2;
  }
  let warned = false;
  const warn = (why: string): void => {
    if (warned) return;
    warned = true;
    io.err(`zenarch bridge: events are not reaching ZenArch (${why}); the tool keeps running.`);
  };
  const pending = new Set<Promise<unknown>>();
  const post = (body: string): void => {
    const info = readServerFile(env["ZENARCH_HOME"] ?? zenarchHome());
    if (info === undefined) return warn("ZenArch is not running");
    const p: Promise<unknown> = fetch(`http://127.0.0.1:${info.port}${CONNECT_EVENTS}`, { method: "POST", headers: { "content-type": "application/json", [CONNECTION_HEADER]: token }, body, redirect: "error", signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? undefined : warn(`HTTP ${r.status}`)))
      .catch((e: unknown) => warn((e as Error).message))
      .finally(() => pending.delete(p));
    pending.add(p);
  };
  const fwd = lineForwarder(post);
  const child = spawn(cmd[0]!, cmd.slice(1), { stdio: ["inherit", "pipe", "inherit"], shell: false });
  child.stdout.on("data", (chunk: Buffer) => {
    write(chunk);
    fwd.feed(chunk);
  });
  return await new Promise<number>((resolve) => {
    child.once("error", (e) => {
      io.err(`zenarch bridge: cannot start ${cmd[0]}: ${e.message}`);
      resolve(127);
    });
    child.once("close", (code) => {
      fwd.end();
      void Promise.allSettled([...pending]).then(() => resolve(code ?? 1));
    });
  });
}
