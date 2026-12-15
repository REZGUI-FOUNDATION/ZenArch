// The live stream for the screen (part 1.8, #61): Server-Sent Events at /api/stream.
// Changes are coalesced: sent 250 ms after the last change, and at most 1 s after the first one.
// Each message carries an increasing id, so the browser never lets an old update win.
import { mkdirSync, readdirSync, statSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { resolveInside } from "../core/paths.ts";
import { SECURITY_HEADERS } from "./guard.ts";
import type { Route } from "./http.ts";
import { currentSitrep } from "./source.ts";

export const QUIET_MS = 250;
export const MAX_WAIT_MS = 1000;

/** Calls flush once a burst of pokes goes quiet, but never later than maxMs after the first poke. */
export class Coalescer {
  #quiet: ReturnType<typeof setTimeout> | undefined;
  #max: ReturnType<typeof setTimeout> | undefined;
  readonly #flush: () => void;
  readonly #quietMs: number;
  readonly #maxMs: number;

  constructor(flush: () => void, quietMs = QUIET_MS, maxMs = MAX_WAIT_MS) {
    this.#flush = flush;
    this.#quietMs = quietMs;
    this.#maxMs = maxMs;
  }

  poke(): void {
    if (this.#quiet !== undefined) clearTimeout(this.#quiet);
    this.#quiet = setTimeout(() => this.#fire(), this.#quietMs);
    this.#max ??= setTimeout(() => this.#fire(), this.#maxMs);
  }

  stop(): void {
    if (this.#quiet !== undefined) clearTimeout(this.#quiet);
    if (this.#max !== undefined) clearTimeout(this.#max);
    this.#quiet = this.#max = undefined;
  }

  #fire(): void {
    this.stop();
    this.#flush();
  }
}

export interface Stream {
  route: Route;
  close(): void;
}

/** A sum of names, sizes and times of the journal files: it changes when a record is added. */
function fingerprint(dir: string): string {
  try {
    return readdirSync(dir).map((n) => { const s = statSync(path.join(dir, n)); return `${n}:${s.size}:${s.mtimeMs}`; }).join("|");
  } catch {
    return "";
  }
}

export function createStream(home: string, options: { pollMs?: number; pingMs?: number } = {}): Stream {
  const dir = resolveInside(home, "events");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const clients = new Set<ServerResponse>();
  let seq = 0;
  const message = (): string => `id: ${++seq}\nevent: sitrep\ndata: ${JSON.stringify(currentSitrep(home, new Date(), true))}\n\n`;
  const coalescer = new Coalescer(() => {
    if (clients.size === 0) return;
    const text = message();
    for (const res of clients) res.write(text);
  });
  let watcher: FSWatcher | undefined;
  try {
    watcher = watch(dir, () => coalescer.poke());
    watcher.on("error", () => undefined);
  } catch {
    watcher = undefined;
  }
  // The poll catches what the watcher misses (network drives, some editors) and is the fallback.
  let last = fingerprint(dir);
  const poll = setInterval(() => {
    const now = fingerprint(dir);
    if (now !== last) { last = now; coalescer.poke(); }
  }, options.pollMs ?? 1000);
  poll.unref();
  const ping = setInterval(() => { for (const res of clients) res.write(": ping\n\n"); }, options.pingMs ?? 25_000);
  ping.unref();

  const route: Route = (req, res, url) => {
    if (url.pathname !== "/api/stream") return false;
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "text/event-stream; charset=utf-8", connection: "keep-alive" });
    if (req.method === "HEAD") { res.end(); return true; }
    res.write(`retry: 2000\n${message()}`);
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return true;
  };
  return {
    route,
    close() {
      coalescer.stop();
      clearInterval(poll);
      clearInterval(ping);
      watcher?.close();
      for (const res of clients) res.end();
      clients.clear();
    },
  };
}
