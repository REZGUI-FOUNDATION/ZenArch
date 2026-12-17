import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chatCompletion, codeOf, GatewayError, listModels } from "../src/core/local-model-client.ts";
import type { ChatCompletionOptions } from "../src/core/local-model-client.ts";
import { saveSettings } from "../src/core/local-model.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";

const BODY_MARK = "SECRET-RESPONSE-BODY";
const KEY = ["fake", "silence", "SECRET", "value"].join("-");
type Handler = (req: IncomingMessage, res: ServerResponse) => void;

async function gateway(handler: Handler): Promise<{ url: string; close(): Promise<void> }> {
  const server: Server = createServer((q, res) => {
    q.resume();
    q.on("end", () => handler(q, res));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/v1`, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

const piece = (text: string): string => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const turns = [{ role: "user" as const, content: "hi" }];
const ask = (url: string, extra: Partial<ChatCompletionOptions> = {}): Promise<string> =>
  chatCompletion({ endpoint: url, key: KEY, model: "m", messages: turns, onDelta: () => undefined, ...extra });

async function codeOfRun(p: Promise<unknown>): Promise<{ code: string; message: string }> {
  try {
    await p;
  } catch (e) {
    return { code: codeOf(e), message: (e as Error).message };
  }
  assert.fail("expected an error");
}

test("codes: a status gives its code and the sentence, never the response body", async () => {
  const want: [number, string][] = [[401, "key-refused"], [403, "key-refused"], [404, "no-model"], [429, "quota"], [500, "gateway-error"], [503, "gateway-error"], [400, "gateway-error"]];
  let status = 200;
  const g = await gateway((_q, res) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: `${BODY_MARK} ${KEY}` }));
  });
  try {
    for (const [s, code] of want) {
      status = s;
      const r = await codeOfRun(ask(g.url));
      assert.deepEqual(r, { code, message: `HTTP ${s}` });
      const m = await codeOfRun(listModels(g.url, KEY));
      assert.deepEqual(m, { code, message: `HTTP ${s}` });
    }
  } finally {
    await g.close();
  }
});

test("codes: unreachable, empty, bad-answer, cut-off, stopped", async () => {
  const dead = await gateway(() => undefined);
  await dead.close();
  assert.equal((await codeOfRun(ask(dead.url))).code, "unreachable");

  let mode = "empty";
  const g = await gateway((_q, res) => {
    if (mode === "empty") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      return res.end("data: [DONE]\n\n");
    }
    if (mode === "bad") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(`not json ${BODY_MARK}`);
    }
    if (mode === "cut") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(piece("part"));
      setTimeout(() => res.socket?.destroy(), 30);
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" }); // stop: never ends
    res.write(piece("x"));
  });
  try {
    assert.equal((await codeOfRun(ask(g.url))).code, "empty");
    mode = "bad";
    const bad = await codeOfRun(ask(g.url));
    assert.equal(bad.code, "bad-answer");
    assert.ok(!bad.message.includes(BODY_MARK));
    mode = "cut";
    assert.equal((await codeOfRun(ask(g.url))).code, "cut-off");
    mode = "stop";
    const ctl = new AbortController();
    const run = codeOfRun(ask(g.url, { signal: ctl.signal }));
    setTimeout(() => ctl.abort(), 80);
    assert.equal((await run).code, "stopped");
  } finally {
    await g.close();
  }
});

test("silence: nothing before the first piece is slow, even when the headers came early", async () => {
  let early = false;
  const g = await gateway((_q, res) => {
    if (early) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.flushHeaders();
    }
  });
  try {
    const t0 = Date.now();
    assert.equal((await codeOfRun(ask(g.url, { firstMs: 150, silenceMs: 5000 }))).code, "slow");
    assert.ok(Date.now() - t0 < 2000);
    early = true;
    assert.equal((await codeOfRun(ask(g.url, { firstMs: 150, silenceMs: 5000 }))).code, "slow", "headers are not the first piece");
  } finally {
    await g.close();
  }
});

test("silence: a pause after the first piece is slow; a long reply that keeps talking is not", async () => {
  let mode = "pause";
  const g = await gateway(async (_q, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (mode === "pause") {
      res.write(piece("a"));
      return;
    }
    for (let i = 0; i < 12; i++) {
      res.write(i % 2 === 0 ? piece(`p${i} `) : ": keep-alive\n\n"); // a keep-alive counts as a byte
      await sleep(50);
    }
    res.end("data: [DONE]\n\n");
  });
  try {
    assert.equal((await codeOfRun(ask(g.url, { firstMs: 3000, silenceMs: 150 }))).code, "slow");
    mode = "long";
    const pieces: string[] = [];
    const reply = await ask(g.url, { firstMs: 200, silenceMs: 200, onDelta: (p) => pieces.push(p) });
    assert.equal(reply, "p0 p2 p4 p6 p8 p10 ", "600 ms in all, over both limits, and still fine");
    assert.equal(pieces.length, 6);
  } finally {
    await g.close();
  }
});

test("timers: every timer is cleared or unref'd after a reply", async () => {
  const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  const made: NodeJS.Timeout[] = [];
  const cleared = new Set<unknown>();
  globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    const t = real.set(fn, ms);
    made.push(t);
    return t;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((t: NodeJS.Timeout) => {
    cleared.add(t);
    return real.clear(t);
  }) as typeof clearTimeout;
  const g = await gateway((q, res) => {
    if (q.url?.endsWith("/completions")) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      return res.end(`${piece("ok")}data: [DONE]\n\n`);
    }
    res.writeHead(500);
    res.end();
  });
  try {
    assert.equal(await ask(g.url), "ok");
    assert.ok(made.length > 0);
    for (const t of made) assert.ok(cleared.has(t) && !t.hasRef(), "cleared and not holding the process");
  } finally {
    globalThis.setTimeout = real.set;
    globalThis.clearTimeout = real.clear;
    await g.close();
  }
});

test("route: the stream line carries the code beside the old error text", async () => {
  const g = await gateway((q, res) => {
    if (q.url?.endsWith("/models")) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ data: [{ id: "m" }] }));
    }
    res.writeHead(429, { "content-type": "application/json" });
    res.end(BODY_MARK);
  });
  const home = mkdtempSync(path.join(tmpdir(), "zen-silence-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
  try {
    saveSettings(home, { endpoint: g.url, enabled: true, model: "m", key: KEY });
    const body = await new Promise<string>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/chat/local", method: "POST", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
        let out = "";
        res.on("data", (c) => (out += c));
        res.on("end", () => resolve(out));
      });
      req.on("error", reject);
      req.end(JSON.stringify({ text: "hello" }));
    });
    const last = JSON.parse(body.trim().split("\n").at(-1)!) as Record<string, unknown>;
    assert.deepEqual(last, { error: "HTTP 429", code: "quota" });
    assert.ok(!body.includes(BODY_MARK) && !body.includes(KEY));
  } finally {
    await s.close();
    await g.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("codeOf: a plain error is a gateway error", () => {
  assert.equal(codeOf(new Error("x")), "gateway-error");
  assert.equal(codeOf(new GatewayError("quota", "q")), "quota");
});
