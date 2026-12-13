import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendInbox, appendOutbox, readMessages } from "../src/core/chat.ts";
import { saveSettings } from "../src/core/local-model.ts";
import { assistantRoute, historyFor } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";
import { isThreadId, listThreads, threadSession } from "../src/server/local-threads.ts";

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

test("thread ids and storage names", () => {
  for (const ok of ["default", "abcdefgh", "a1b2c3d4e5f6a7b8", "x".repeat(32)]) assert.equal(isThreadId(ok), true, ok);
  for (const bad of ["", "short", "ABCDEFGH", "abc_defgh", "../etcetera", "x".repeat(33), 5, undefined]) assert.equal(isThreadId(bad), false, String(bad));
  assert.equal(threadSession("default"), "_local");
  assert.equal(threadSession("abcdefgh"), "_local_abcdefgh");
});

test("threads: history is per thread, list is newest first with title and count", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-thr-"));
  try {
    assert.deepEqual(listThreads(home), []);
    appendInbox(home, "_local", "first\n  question about the default thread that is quite long indeed, longer than sixty characters in total");
    appendOutbox(home, "_local", undefined, "answer");
    const t0 = Date.now();
    while (Date.now() <= t0 + 2) { /* distinct timestamps: fast machines write both in the same millisecond */ }
    appendInbox(home, "_local_abcdefgh", "other thread");
    appendInbox(home, "plainsession", "not a local thread");
    const list = listThreads(home);
    assert.deepEqual(list.map((t) => t.id), ["abcdefgh", "default"]);
    assert.equal(list[1]?.count, 2);
    assert.equal(list[0]?.count, 1);
    assert.equal(list[0]?.title, "other thread");
    assert.ok((list[1]?.title.length ?? 99) <= 60 && !list[1]?.title.includes("\n"));
    assert.deepEqual(historyFor(home, "abcdefgh").map((t) => t.content), ["other thread"]);
    assert.equal(historyFor(home).length, 2);
    assert.equal(readMessages(home, "_local").length, 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("routes: new thread on first message, list, invalid id 400, default unchanged", async () => {
  const gw = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "ok" } }] })}\n\n`);
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((r) => gw.listen(0, "127.0.0.1", () => r()));
  const home = mkdtempSync(path.join(tmpdir(), "zen-thr2-"));
  saveSettings(home, { enabled: true, endpoint: `http://127.0.0.1:${(gw.address() as AddressInfo).port}/v1`, model: "m" });
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
  const h = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
  const get = (p: string): Promise<Res> => call(s.port, "GET", p, { "x-zenarch-token": "tok" });
  const post = (b: unknown): Promise<Res> => call(s.port, "POST", "/api/chat/local", h, JSON.stringify(b));
  try {
    assert.equal((await post({ text: "hello default" })).status, 200);
    assert.equal((await post({ text: "hello new", thread: "abcd1234" })).status, 200);
    assert.equal((await post({ text: "x", thread: "BAD" })).status, 400);
    assert.equal((await post({ text: "x", thread: 5 })).status, 400);
    assert.equal((await get("/api/chat/local?thread=..%2Fx")).status, 400);
    const d = JSON.parse((await get("/api/chat/local")).body);
    assert.equal(d.thread, "default");
    assert.deepEqual(d.messages.map((m: { text: string }) => m.text), ["hello default", "ok"]);
    const t = JSON.parse((await get("/api/chat/local?thread=abcd1234")).body);
    assert.equal(t.thread, "abcd1234");
    assert.deepEqual(t.messages.map((m: { text: string }) => m.text), ["hello new", "ok"]);
    assert.deepEqual(JSON.parse((await get("/api/chat/local?thread=zzzzzzzz")).body).messages, []);
    const list = JSON.parse((await get("/api/chat/local/threads")).body).threads;
    assert.deepEqual(list.map((x: { id: string }) => x.id), ["abcd1234", "default"]);
    assert.equal(list[0].title, "hello new");
    assert.equal((await call(s.port, "POST", "/api/chat/local/threads", h, "{}")).status, 405);
  } finally {
    await s.close();
    gw.closeAllConnections();
    gw.close();
    rmSync(home, { recursive: true, force: true });
  }
});
