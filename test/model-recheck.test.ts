// The `model` health part is checked at once after a model connects or a chat changes, not at the next 10-minute round (18/12/2026).
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendOutbox, writeLink } from "../src/core/chat.ts";
import { ANSWER_PREFIX, sendProbe } from "../src/core/chat-ready.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startChatProbe } from "../src/server/chat-probe.ts";
import { startServer } from "../src/server/http.ts";
import { done, fakeGateway, KEY, sse, text } from "./assistant-fake.ts";
import type { Handler } from "./assistant-fake.ts";

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

test("the chat timer calls onChange once when a chat becomes ready, and not while nothing changes", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-recheck-"));
  let n = 0;
  const probe = startChatProbe(home, 20, Date.now, () => void n++);
  try {
    writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/w", startedAt: "2026-12-18T10:00:00.000Z" });
    await wait(120); // linked: starting, then checking
    const afterLink = n;
    assert.ok(afterLink >= 1, "a new chat is a change");
    await wait(120);
    assert.equal(n, afterLink, "no change, no call");
    const token = sendProbe(home, "s1", Date.now(), true) as string;
    appendOutbox(home, "s1", undefined, `${ANSWER_PREFIX}${token}`);
    await wait(120);
    assert.ok(n > afterLink, "the answer is a change");
  } finally {
    probe.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a successful connect asks for the model check; a failed one does not", async () => {
  const ok: Handler = (p, res) => {
    if (p.path.endsWith("/models")) return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [{ id: "auto" }] }));
    sse(res); text(res, "Hello, I am a model on this PC."); done(res);
  };
  const g = await fakeGateway(ok);
  const bad = await fakeGateway((_p, res) => void res.writeHead(401, { "content-type": "application/json" }).end("{}"));
  const home = mkdtempSync(path.join(tmpdir(), "zen-recheck-"));
  let n = 0;
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, {}, { parts: async () => [], claudeConnected: () => false, helloFirstMs: 3000 }, undefined, undefined, () => void n++)] });
  const post = (body: unknown): Promise<number> => new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: s.port, path: "/api/assistant/connect", method: "POST", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode ?? 0)); });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
  try {
    assert.equal(await post({ endpoint: bad.url, name: "Bad", key: KEY, lang: "en" }), 200);
    const failed = n;
    assert.equal(failed, 0, "a connect that failed does not ask");
    assert.equal(await post({ endpoint: g.url, name: "Mine", key: KEY, lang: "en" }), 200);
    assert.equal(n, failed + 1);
  } finally {
    await s.close();
    await g.close();
    await bad.close();
    rmSync(home, { recursive: true, force: true });
  }
});
