// Task P6-006: the web app manifest and the shell-only service worker.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

import { CSP } from "../src/server/guard.ts";

const PUBLIC = new URL("../ui/public/", import.meta.url);
const ORIGIN = "http://127.0.0.1:3700";

type Handler = (event: Record<string, unknown>) => void;

/** Load sw.js into a fake worker scope; returns its handlers and what it stored. */
function worker(network: (url: string) => Promise<Response>) {
  const handlers: Record<string, Handler> = {};
  const stored = new Map<string, Response>();
  const cache = { put: async (req: Request, res: Response) => void stored.set(req.url, res) };
  const self = { location: { origin: ORIGIN }, skipWaiting: () => undefined, addEventListener: (type: string, fn: Handler) => (handlers[type] = fn) };
  const caches = { open: async () => cache, keys: async () => [], delete: async () => true, match: async (req: Request) => stored.get(req.url) };
  runInNewContext(readFileSync(new URL("sw.js", PUBLIC), "utf8"), { self, caches, fetch: (req: Request) => network(req.url), URL, Response, Promise });
  return { handlers, stored };
}

/** Dispatch one fetch event; returns the response it answered with, or undefined when it let the browser go on. */
async function dispatch(handlers: Record<string, Handler>, url: string, method = "GET"): Promise<Response | undefined> {
  let answer: Promise<Response> | undefined;
  const waits: Promise<unknown>[] = [];
  handlers["fetch"]?.({ request: new Request(url, { method }), respondWith: (p: Promise<Response>) => (answer = p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
  const res = answer === undefined ? undefined : await answer;
  await Promise.all(waits);
  return res;
}

const ok = (type: string) => new Response("x", { status: 200, headers: { "content-type": type } });

describe("installable web app (P6-006)", () => {
  it("has a manifest that opens the cockpit standalone, with no data in it", () => {
    const m = JSON.parse(readFileSync(new URL("manifest.webmanifest", PUBLIC), "utf8")) as Record<string, unknown>;
    assert.equal(m["start_url"], "/");
    assert.equal(m["display"], "standalone");
    assert.ok(Array.isArray(m["icons"]) && m["icons"].length > 0);
    assert.deepEqual(Object.keys(m).sort(), ["background_color", "display", "icons", "name", "scope", "short_name", "start_url", "theme_color"]);
  });

  it("caches the shell from the network, and answers it from the cache when the network is gone", async () => {
    let online = true;
    const { handlers, stored } = worker(async (url) => {
      if (!online) throw new TypeError("offline");
      return url.endsWith(".js") ? ok("text/javascript; charset=utf-8") : ok("text/html; charset=utf-8");
    });
    assert.equal((await dispatch(handlers, `${ORIGIN}/assets/index-abc.js`))?.status, 200);
    assert.ok(stored.has(`${ORIGIN}/assets/index-abc.js`));
    online = false;
    assert.equal((await dispatch(handlers, `${ORIGIN}/assets/index-abc.js`))?.status, 200, "from the cache");
  });

  it("never touches data: /api/, /pair, /connect/, writes and other origins go to the network untouched", async () => {
    const { handlers, stored } = worker(async () => ok("application/json"));
    for (const p of ["/api/sitrep", "/api/decisions", "/pair", "/pair/pair.js", "/connect/events"]) assert.equal(await dispatch(handlers, `${ORIGIN}${p}`), undefined, p);
    assert.equal(await dispatch(handlers, `${ORIGIN}/api/decisions/answer`, "POST"), undefined);
    assert.equal(await dispatch(handlers, "https://example.com/x.js"), undefined);
    assert.equal(stored.size, 0);
  });

  it("does not keep an answer that is not a shell type", async () => {
    const { handlers, stored } = worker(async () => ok("application/json"));
    await dispatch(handlers, `${ORIGIN}/something.json`);
    assert.equal(stored.size, 0);
  });

  it("lets the CSP allow our own worker and manifest only", () => {
    assert.match(CSP, /worker-src 'self'/);
    assert.match(CSP, /manifest-src 'self'/);
    assert.match(CSP, /default-src 'none'/);
  });
});
