import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chatCompletion, listModels } from "../src/core/local-model-client.ts";
import { appendInbox, appendOutbox } from "../src/core/chat.ts";
import { saveSettings } from "../src/core/local-model.ts";
import { assistantRoute, historyFor } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";

const KEY = ["fake", "local", "SECRET", "value"].join("-");

interface Seen { auth: string | undefined; body: string; path: string }
type Handler = (req: IncomingMessage, res: ServerResponse, seen: Seen) => void;

async function gateway(handler: Handler): Promise<{ url: string; seen: Seen[]; close(): Promise<void> }> {
  const seen: Seen[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const s = { auth: req.headers.authorization, body, path: req.url ?? "" };
      seen.push(s);
      handler(req, res, s);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/v1`, seen, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

const sse = (res: ServerResponse, pieces: string[]): void => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const p of pieces) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`);
  res.end("data: [DONE]\n\n");
};
const models: Handler = (_q, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ data: [{ id: "b" }, { id: "a" }, { id: 5 }, {}] }));
};

type Res = { status: number; body: string };
function call(port: number, method: string, p: string, headers: Record<string, string>, body?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const f = path.join(dir, n);
    return statSync(f).isDirectory() ? files(f) : [f];
  });
}

async function withZen(fn: (z: { home: string; port: number; get: (p: string) => Promise<Res>; post: (p: string, b: unknown, extra?: Record<string, string>) => Promise<Res>; bodies: string[] }) => Promise<void>): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-local-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
  const bodies: string[] = [];
  const get = async (p: string): Promise<Res> => {
    const r = await call(s.port, "GET", p, { "x-zenarch-token": "tok" });
    bodies.push(r.body);
    return r;
  };
  const post = async (p: string, b: unknown, extra: Record<string, string> = {}): Promise<Res> => {
    const headers: Record<string, string> = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json", ...extra };
    for (const k of Object.keys(headers)) if (headers[k] === "") delete headers[k];
    const r = await call(s.port, "POST", p, headers, JSON.stringify(b));
    bodies.push(r.body);
    return r;
  };
  try {
    await fn({ home, port: s.port, get, post, bodies });
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
}

const lines = (r: Res): Record<string, unknown>[] => r.body.trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);

test("client: models list is sorted strings; Bearer only when a key is set", async () => {
  const g = await gateway(models);
  try {
    assert.deepEqual(await listModels(g.url), ["a", "b"]);
    assert.equal(g.seen[0]!.auth, undefined);
    await listModels(g.url, KEY);
    assert.equal(g.seen[1]!.auth, `Bearer ${KEY}`);
    assert.equal(g.seen[1]!.path, "/v1/models");
  } finally {
    await g.close();
  }
});

test("client: SSE reply, JSON reply, 32000 cap", async () => {
  let mode = "sse";
  const g = await gateway((_q, res) => {
    if (mode === "sse") return sse(res, ["Hel", "lo"]);
    if (mode === "big") return sse(res, ["x".repeat(30000), "y".repeat(5000)]);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "plain" } }] }));
  });
  try {
    const pieces: string[] = [];
    const msgs = [{ role: "user" as const, content: "hi" }];
    assert.equal(await chatCompletion({ endpoint: g.url, model: "m", messages: msgs, onDelta: (p) => pieces.push(p) }), "Hello");
    assert.deepEqual(pieces, ["Hel", "lo"]);
    assert.deepEqual(JSON.parse(g.seen[0]!.body), { model: "m", messages: msgs, stream: true });
    mode = "json";
    assert.equal(await chatCompletion({ endpoint: g.url, model: "m", messages: msgs, onDelta: () => undefined }), "plain");
    mode = "big";
    assert.equal((await chatCompletion({ endpoint: g.url, model: "m", messages: msgs, onDelta: () => undefined })).length, 32000);
  } finally {
    await g.close();
  }
});

test("client: 401 error has no key and no body; redirect refused; non-loopback refused", async () => {
  const g = await gateway((q, res) => {
    if (q.url?.includes("chat")) {
      res.writeHead(302, { location: "http://127.0.0.1:1/x" });
      return res.end();
    }
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: `bad key ${KEY}` }));
  });
  try {
    await assert.rejects(listModels(g.url, KEY), (e: Error) => e.message === "HTTP 401" && !e.message.includes(KEY));
    await assert.rejects(chatCompletion({ endpoint: g.url, key: KEY, model: "m", messages: [], onDelta: () => undefined }), (e: Error) => /redirect/.test(e.message) && !e.message.includes(KEY));
    for (const bad of ["http://example.com/v1", "http://10.0.0.5:1/v1", "http://127.0.0.1.evil.com/v1"]) {
      await assert.rejects(listModels(bad, KEY), /loopback/, bad);
      await assert.rejects(chatCompletion({ endpoint: bad, key: KEY, model: "m", messages: [], onDelta: () => undefined }), /loopback/, bad);
    }
  } finally {
    await g.close();
  }
});

test("routes: settings, test, chat stream, history roles, and the key stays out of everything", async () => {
  const g = await gateway((q, res) => (q.url?.endsWith("/models") ? models(q, res, { auth: undefined, body: "", path: "" }) : sse(res, ["He", "llo"])));
  try {
    await withZen(async ({ home, get, post, bodies }) => {
      assert.equal((await post("/api/assistant", { choice: "local", enabled: true, endpoint: g.url, model: "a", key: KEY })).status, 200);
      assert.equal((await post("/api/assistant", { enabled: "yes" })).status, 400);
      assert.equal((await post("/api/assistant", { endpoint: "http://example.com" })).status, 400);
      const pub = JSON.parse((await get("/api/assistant")).body);
      assert.deepEqual(pub, { choice: "local", local: { enabled: true, endpoint: g.url, model: "a", images: false, keySet: true }, gateways: [{ id: "default", name: new URL(g.url).host, endpoint: g.url, images: false, keySet: true }], active: "default", gatewayWatch: { watch: null, always: false } });

      const t = JSON.parse((await post("/api/assistant/test", {})).body);
      assert.deepEqual(t, { ok: true, models: ["a", "b"], routes: [], suggested: "a" });
      assert.equal(g.seen.at(-1)!.auth, `Bearer ${KEY}`);
      // a different endpoint never gets the saved key
      const other = await gateway(models);
      try {
        assert.equal(JSON.parse((await post("/api/assistant/test", { endpoint: other.url })).body).ok, true);
        assert.equal(other.seen[0]!.auth, undefined);
      } finally {
        await other.close();
      }
      const bad = JSON.parse((await post("/api/assistant/test", { endpoint: "http://example.com" })).body);
      assert.equal(bad.ok, false);

      const r = await post("/api/chat/local", { text: "hi there" });
      assert.equal(r.status, 200);
      const ls = lines(r);
      assert.equal((ls[0]!["message"] as { text: string }).text, "hi there");
      assert.deepEqual(ls.slice(1, 3), [{ delta: "He" }, { delta: "llo" }]);
      assert.equal((ls[3]!["reply"] as { text: string }).text, "Hello");
      await post("/api/chat/local", { text: "again" });
      const sent = JSON.parse(g.seen.at(-1)!.body) as { messages: { role: string; content: string }[] };
      assert.deepEqual(sent.messages.map((m) => m.role), ["system", "user", "assistant", "user"]);
      assert.match(sent.messages[0]!.content, /same language as the user/);
      const list = JSON.parse((await get("/api/chat/local")).body);
      assert.equal(list.enabled, true);
      assert.equal(list.messages.length, 4);

      // the key is nowhere but its own file
      for (const b of bodies) assert.equal(b.includes(KEY), false);
      for (const f of files(home)) if (path.basename(f) !== "local-model.key") assert.equal(readFileSync(f, "utf8").includes(KEY), false, f);
      const audit = files(home).filter((f) => f.includes("audit")).map((f) => readFileSync(f, "utf8")).join("");
      assert.match(audit, /assistant\.settings/);
      assert.match(audit, /chat\.local\.send/);
      assert.equal(audit.includes("hi there"), false);
    });
  } finally {
    await g.close();
  }
});

test("routes: 409 when off, 403 without Origin, 409 while busy, abort on disconnect", async () => {
  let release: (() => void) | undefined;
  let aborted = false;
  const g = await gateway((_q, res) => {
    res.on("close", () => { if (!res.writableFinished) aborted = true; });
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "x" } }] })}\n\n`);
    release = () => { res.end("data: [DONE]\n\n"); };
  });
  try {
    await withZen(async ({ home, port, post }) => {
      assert.equal((await post("/api/chat/local", { text: "hi" })).status, 409);
      assert.equal((await post("/api/assistant", { enabled: true }, {})).status, 400); // no endpoint yet
      saveSettings(home, { enabled: true, endpoint: g.url, model: "m" });
      assert.equal((await post("/api/chat/local", { text: "hi" }, { origin: "" })).status, 403);
      assert.equal((await post("/api/chat/local", { text: "" })).status, 400);
      const first = post("/api/chat/local", { text: "one" });
      for (let i = 0; i < 200 && release === undefined; i++) await new Promise((r) => setImmediate(r));
      const second = await post("/api/chat/local", { text: "two" });
      assert.equal(second.status, 409);
      assert.match(second.body, /still running/);
      release?.();
      assert.equal((await first).status, 200);

      // disconnect mid-reply: the gateway call is aborted and no reply is stored
      release = undefined;
      await new Promise<void>((resolve) => {
        const req = request({ host: "127.0.0.1", port, path: "/api/chat/local", method: "POST", headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "content-type": "application/json" } }, (res) => {
          // Wait for the gateway's first piece: the message echo comes before the gateway call, and a
          // disconnect then aborts a fetch that never reached the gateway (P1-068).
          let got = "";
          res.on("data", (c: Buffer) => { got += String(c); if (got.includes('"delta"')) { req.destroy(); resolve(); } });
        });
        req.on("error", () => undefined);
        req.end(JSON.stringify({ text: "three" }));
      });
      for (let i = 0; i < 500 && !aborted; i++) await new Promise((r) => setTimeout(r, 10));
      assert.equal(aborted, true);
    });
  } finally {
    await g.close();
  }
});

test("history: last 20 messages, oldest dropped over 24000 characters", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-hist-"));
  try {
    // Distinct times: messages written in the same millisecond sort inbox first (chat.ts), which is not what this test checks.
    const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
    const line = (id: string, dir: string, n: number) => `${JSON.stringify({ id, dir, text: id, at: at(n) })}\n`;
    mkdirSync(path.join(home, "chat", "_local"), { recursive: true });
    let inbox = "", outbox = "";
    for (let i = 0; i < 15; i++) {
      inbox += line(`q${i}`, "in", 2 * i);
      outbox += line(`a${i}`, "out", 2 * i + 1);
    }
    writeFileSync(path.join(home, "chat", "_local", "inbox.jsonl"), inbox);
    writeFileSync(path.join(home, "chat", "_local", "outbox.jsonl"), outbox);
    const h = historyFor(home);
    assert.equal(h.length, 20);
    assert.equal(h[0]!.content, "q5");
    for (let i = 0; i < 8; i++) appendInbox(home, "_local", "z".repeat(4000));
    const big = historyFor(home);
    assert.ok(big.reduce((n, t) => n + t.content.length, 0) <= 24000);
    assert.equal(big.at(-1)!.content.length, 4000);
    // a message sent in the same millisecond as the previous reply still comes after it (P1-068)
    rmSync(path.join(home, "chat"), { recursive: true, force: true });
    mkdirSync(path.join(home, "chat", "_local"), { recursive: true });
    writeFileSync(path.join(home, "chat", "_local", "inbox.jsonl"), line("q", "in", 0) + line("now", "in", 1));
    writeFileSync(path.join(home, "chat", "_local", "outbox.jsonl"), line("a", "out", 1));
    assert.deepEqual(historyFor(home, undefined, "now").map((t) => `${t.role}:${t.content}`), ["user:q", "assistant:a", "user:now"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
